import {
	Completion,
	CompletionContext,
	CompletionResult,
	CompletionSource,
	ifNotIn,
	snippetCompletion,
} from "@codemirror/autocomplete"
import { syntaxTree } from "@codemirror/language"
import { Text } from "@codemirror/state"
import { IterMode, NodeWeakMap, SyntaxNode, SyntaxNodeRef } from "@lezer/common"

import { builtins, stdNamespaces, StdEntry } from "./std.js"
import { completeWords } from "./complete-words.js"

const keywordNames =
	"addrspace align allowzero and anyframe anytype asm break callconv catch comptime const continue defer else enum errdefer error export extern fn for if inline linksection noalias noinline nosuspend opaque or orelse packed pub resume return struct suspend switch test threadlocal try union unreachable var volatile while"

const valueNames = "true false null undefined"

const primitiveTypes =
	"i8 u8 i16 u16 i32 u32 i64 u64 i128 u128 isize usize u1 u2 u3 u4 u5 u6 u7 u21 c_char c_short c_ushort c_int c_uint c_long c_ulong c_longlong c_ulonglong c_longdouble f16 f32 f64 f80 f128 bool anyopaque void noreturn type anyerror comptime_int comptime_float"

export const keywords: Completion[] = [
	...keywordNames.split(" ").map((label) => ({ label, type: "keyword" })),
	...valueNames.split(" ").map((label) => ({ label, type: "constant" })),
	...primitiveTypes.split(" ").map((label) => ({ label, type: "type" })),
]

export const snippets: Completion[] = [
	snippetCompletion('const std = @import("std");', { label: "import std", detail: "declaration", type: "keyword" }),
	snippetCompletion("fn ${name}(${params}) ${void} {\n\t${}\n}", { label: "fn", detail: "definition", type: "keyword" }),
	snippetCompletion("pub fn ${name}(${params}) ${void} {\n\t${}\n}", {
		label: "pub fn",
		detail: "definition",
		type: "keyword",
	}),
	snippetCompletion("const ${Name} = struct {\n\t${}\n};", { label: "struct", detail: "definition", type: "keyword" }),
	snippetCompletion("const ${Name} = enum {\n\t${}\n};", { label: "enum", detail: "definition", type: "keyword" }),
	snippetCompletion("const ${Name} = union(enum) {\n\t${}\n};", {
		label: "union",
		detail: "definition",
		type: "keyword",
	}),
	snippetCompletion("const ${Name} = error{\n\t${},\n};", { label: "error", detail: "error set", type: "keyword" }),
	snippetCompletion("if (${condition}) {\n\t${}\n}", { label: "if", detail: "block", type: "keyword" }),
	snippetCompletion("if (${condition}) {\n\t${}\n} else {\n\t\n}", { label: "if", detail: "/ else block", type: "keyword" }),
	snippetCompletion("if (${optional}) |${value}| {\n\t${}\n}", { label: "if", detail: "capture", type: "keyword" }),
	snippetCompletion("while (${condition}) {\n\t${}\n}", { label: "while", detail: "loop", type: "keyword" }),
	snippetCompletion("while (${i} < ${n}) : (${i} += 1) {\n\t${}\n}", {
		label: "while",
		detail: "counter loop",
		type: "keyword",
	}),
	snippetCompletion("for (${items}) |${item}| {\n\t${}\n}", { label: "for", detail: "loop", type: "keyword" }),
	snippetCompletion("for (0..${n}) |${i}| {\n\t${}\n}", { label: "for", detail: "range loop", type: "keyword" }),
	snippetCompletion("switch (${value}) {\n\t${} => ${},\n\telse => ${},\n}", {
		label: "switch",
		detail: "expression",
		type: "keyword",
	}),
	snippetCompletion("try ${expression}", { label: "try", detail: "error union", type: "keyword" }),
	snippetCompletion("catch |${err}| {\n\t${}\n}", { label: "catch", detail: "error union", type: "keyword" }),
	snippetCompletion("catch |${err}| switch (${err}) {\n\terror.${} => ${},\n\telse => |e| return e,\n}", {
		label: "catch",
		detail: "switch on error",
		type: "keyword",
	}),
	snippetCompletion("defer ${};", { label: "defer", detail: "statement", type: "keyword" }),
	snippetCompletion("errdefer ${};", { label: "errdefer", detail: "statement", type: "keyword" }),
	snippetCompletion('test "${name}" {\n\t${}\n}', { label: "test", detail: "block", type: "keyword" }),
]

const builtinCompletions: Completion[] = builtins.map(([label, args]) =>
	snippetCompletion(args == 0 ? `${label}()` : `${label}(\${})`, {
		label,
		type: "function",
		detail: args < 0 ? "(...)" : `(${args} argument${args == 1 ? "" : "s"})`,
	}),
)

// Positions where nothing should be completed: in strings, comments and names being declared.
const dontComplete = [
	"StringLiteral",
	"StringLiteralSingle",
	"CharLiteral",
	"LineComment",
	"DocComment",
	"ContainerDocComment",
	"Name",
	"FnName",
	"ParamName",
	"PayloadName",
	"FieldName",
	"BlockLabel",
	"BreakLabel",
	"TestName",
]

function inDontComplete(context: CompletionContext): boolean {
	for (let node: SyntaxNode | null = syntaxTree(context.state).resolveInner(context.pos, -1); node; node = node.parent)
		if (dontComplete.includes(node.name)) return true
	return false
}

/// Completes builtins such as `@import` and `@intCast` after `@`.
export const builtinCompletionSource: CompletionSource = (context) => {
	let word = context.matchBefore(/@\w*/)
	if (!word || inDontComplete(context)) return null
	return { from: word.from, options: builtinCompletions, validFor: /^@\w*$/ }
}

//// Names declared in the file.

// Nodes that open a scope. A name declared directly in one is visible inside it.
const ScopeNodes = new Set([
	"Program",
	"ContainerBlock",
	"Block",
	"Decl",
	"ForStatement",
	"ForExpr",
	"ForTypeExpr",
	"WhileStatement",
	"WhileExpr",
	"WhileTypeExpr",
	"IfStatement",
	"IfExpr",
	"IfTypeExpr",
	"SwitchProng",
	"BinaryExpr",
])

// In a block, locals are visible only after their declaration. In a container, order doesn't matter.
const OrderedScopes = new Set(["Block"])

type Def = Completion & { pos: number }

function varType(proto: SyntaxNode, doc: Text): string {
	let value = proto.nextSibling
	if (value?.name == "Expr") {
		let text = doc.sliceString(value.from, Math.min(value.to, value.from + 40))
		if (/^(extern\s+|packed\s+)?(struct|enum|union|opaque)\b|^error\s*\{/.test(text)) return "class"
	}
	return proto.firstChild?.name == "var" ? "variable" : "constant"
}

const cache = new NodeWeakMap<Def[]>()

function getScope(doc: Text, node: SyntaxNode): Def[] {
	let cached = cache.get(node)
	if (cached) return cached
	let defs: Def[] = []
	let top = true
	let def = (n: SyntaxNodeRef, type: string) => defs.push({ label: doc.sliceString(n.from, n.to), type, pos: n.from })
	node.cursor(IterMode.IncludeAnonymous).iterate((n) => {
		if (top) {
			top = false
			return
		}
		if (n.name == "Name") {
			let proto = n.node.parent!
			def(n, varType(proto, doc))
		} else if (n.name == "FnName") {
			def(n, "function")
		} else if (n.name == "ParamName") {
			def(n, "variable")
		} else if (n.name == "PayloadName") {
			def(n, "variable")
		} else if (n.name == "Decl") {
			// A function's name belongs to the outer scope, and its parameters to the Decl.
			let fn = n.node.getChild("FnProto")
			let name = fn?.getChild("FnName")
			if (name) def(name, "function")
			else {
				let proto = n.node.getChild("GlobalVarDecl")?.getChild("VarDeclProto")
				let varName = proto?.getChild("Name")
				if (proto && varName) def(varName, varType(proto, doc))
			}
			return false
		} else if (ScopeNodes.has(n.name)) {
			return false
		} else if (!n.name && n.to - n.from > 8192) {
			for (let d of getScope(doc, n.node)) defs.push(d)
			return false
		}
	})
	cache.set(node, defs)
	return defs
}

function scopeDefs(doc: Text, node: SyntaxNode, pos: number): Def[] {
	let defs = getScope(doc, node)
	return OrderedScopes.has(node.name) ? defs.filter((d) => d.pos < pos) : defs
}

const identifier = /^[A-Za-z_][\w]*$/

/// Completes the names declared in the file that are in scope at the cursor.
export const localCompletionSource: CompletionSource = (context) => {
	let inner = syntaxTree(context.state).resolveInner(context.pos, -1)
	if (inDontComplete(context)) return null
	if (context.matchBefore(/[.@]\w*$/)) return null
	let word = context.matchBefore(/[A-Za-z_]\w*$/)
	if (!word && !context.explicit) return null
	let seen = new Set<string>()
	let options: Completion[] = []
	for (let pos: SyntaxNode | null = inner; pos; pos = pos.parent) {
		if (!ScopeNodes.has(pos.name)) continue
		for (let d of scopeDefs(context.state.doc, pos, context.pos)) {
			if (seen.has(d.label)) continue
			seen.add(d.label)
			options.push({ label: d.label, type: d.type })
		}
	}
	return { options, from: word ? word.from : context.pos, validFor: identifier }
}

//// Members after a dot.

const memberLists: Record<string, StdEntry[]> = {
	...stdNamespaces,
	"std.StringHashMap": stdNamespaces["std.AutoHashMap"],
	"std.array_list.Managed": stdNamespaces["std.ArrayList"],
}

// Turns `std.mem`, `@import("std").mem` or `std.ArrayList(u8)` into a key such as "std.mem".
function normalisePath(path: string): string {
	return path
		.replace(/@import\(\s*"std"\s*\)/g, "std")
		.replace(/\([^()]*\)/g, "")
		.replace(/\s+/g, "")
}

// Finds what names in the file stand for, such as `const mem = std.mem;` or `var list: std.ArrayList(u8) = .empty;`.
function fileAliases(text: string): Map<string, string> {
	let aliases = new Map<string, string>()
	let path = String.raw`((?:@import\(\s*"std"\s*\)|[A-Za-z_]\w*)(?:\s*\.\s*[A-Za-z_]\w*|\([^()]*\))*)`
	let decl = new RegExp(String.raw`\b(?:const|var)\s+([A-Za-z_]\w*)\s*(?::\s*${path}\s*)?(?:=\s*(?:try\s+)?${path})?`, "g")
	for (let [, name, typePath, valuePath] of text.matchAll(decl)) {
		if (typePath) aliases.set(name, normalisePath(typePath))
		else if (valuePath) aliases.set(name, normalisePath(valuePath))
	}
	// Parameters such as `list: *std.ArrayList(u8)`.
	let param = new RegExp(String.raw`[(,]\s*([A-Za-z_]\w*)\s*:\s*\*?(?:const\s+)?${path}`, "g")
	for (let [, name, typePath] of text.matchAll(param)) if (!aliases.has(name)) aliases.set(name, normalisePath(typePath))
	return aliases
}

function resolve(path: string, aliases: Map<string, string>): string | null {
	for (let i = 0; i < 8; i++) {
		if (memberLists[path]) return path
		let [head, ...rest] = path.split(".")
		let target = aliases.get(head)
		if (target && target != head) {
			path = [target, ...rest].join(".")
			continue
		}
		// `std.ArrayList(u8).empty` is an ArrayList value, so drop the last segment and try again.
		if (rest.length && memberLists[[head, ...rest.slice(0, -1)].join(".")]) {
			let base = [head, ...rest.slice(0, -1)].join(".")
			if (/^std\.(ArrayList|AutoHashMap|StringHashMap|array_list\.Managed)$/.test(base)) return base
		}
		return null
	}
	return null
}

// The pub declarations and fields of a struct, enum or union body.
function containerMembers(doc: Text, block: SyntaxNode): Completion[] {
	let options: Completion[] = []
	for (let child = block.firstChild; child; child = child.nextSibling) {
		if (child.name == "ContainerField") {
			let name = child.getChild("FieldName") ?? child.getChild("TypeExpr")
			if (name) options.push({ label: doc.sliceString(name.from, name.to), type: "property" })
		} else if (child.name == "Decl") {
			let fnName = child.getChild("FnProto")?.getChild("FnName")
			let varName = child.getChild("GlobalVarDecl")?.getChild("VarDeclProto")?.getChild("Name")
			if (fnName) options.push({ label: doc.sliceString(fnName.from, fnName.to), type: "method" })
			else if (varName) options.push({ label: doc.sliceString(varName.from, varName.to), type: "constant" })
		}
	}
	return options.filter((o) => identifier.test(o.label))
}

// The ContainerBlock that a declared name such as `Point` stands for, if the file declares one.
function findContainer(doc: Text, tree: SyntaxNode, name: string): SyntaxNode | null {
	let found: SyntaxNode | null = null
	tree.cursor().iterate((n) => {
		if (found) return false
		if (n.name == "Name" && doc.sliceString(n.from, n.to) == name) {
			let value = n.node.parent?.nextSibling
			let block = value?.getChild("TypeExpr")?.getChild("ContainerDecl")?.getChild("ContainerBlock")
			if (block) found = block
		}
	})
	return found
}

/// Completes members after a dot: `std.mem.`, `std.fmt.`, `std.ArrayList(u8).`, a list variable,
/// `self.` inside a struct, or the name of a struct declared in the file.
export const memberCompletionSource: CompletionSource = (context) => {
	let match = context.matchBefore(
		/(?:@import\(\s*"std"\s*\)|[A-Za-z_]\w*)(?:\s*\.\s*[A-Za-z_]\w*|\([^()]*\))*\s*\.\s*\w*$/,
	)
	if (!match || inDontComplete(context)) return null
	let dot = match.text.lastIndexOf(".")
	let word = match.text.slice(dot + 1).trimStart()
	let from = match.to - word.length
	let path = normalisePath(match.text.slice(0, dot))
	let doc = context.state.doc
	let aliases = fileAliases(doc.toString())
	let key = resolve(path, aliases)
	if (key) {
		let options = memberLists[key].map((e) => ({ ...e }))
		return { from, options, validFor: identifier }
	}
	// Members of a struct declared in the file.
	let tree = syntaxTree(context.state)
	let head = path.split(".")[0]
	let block: SyntaxNode | null = null
	if ((head == "self" || head == "Self") && !path.includes(".")) {
		for (let n: SyntaxNode | null = tree.resolveInner(context.pos, -1); n; n = n.parent)
			if (n.name == "ContainerBlock") {
				block = n
				break
			}
	} else if (!path.includes(".")) {
		// A variable such as `var p = Point.init();` or `p: Point` has the members of `Point`.
		let typeName = aliases.get(head)?.split(".")[0]
		block = findContainer(doc, tree.topNode, head) ?? (typeName ? findContainer(doc, tree.topNode, typeName) : null)
	}
	if (!block) return null
	return { from, options: containerMembers(doc, block), validFor: identifier }
}

const globalSource = completeWords([...snippets, ...keywords])

/// The completion sources used by `zig()`.
export const zigCompletionSources: CompletionSource[] = [
	ifNotIn(dontComplete, (context: CompletionContext): CompletionResult | null => {
		if (context.matchBefore(/[.@]\w*$/)) return null
		return globalSource(context) as CompletionResult | null
	}),
	builtinCompletionSource,
	memberCompletionSource,
	localCompletionSource,
]
