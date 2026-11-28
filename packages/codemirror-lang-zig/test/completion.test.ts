import { describe, expect, it } from "bun:test"
import { CompletionContext, CompletionResult } from "@codemirror/autocomplete"
import { IndentContext, ensureSyntaxTree, foldable, getIndentation, indentUnit } from "@codemirror/language"
import { EditorState } from "@codemirror/state"
import { highlightTree, classHighlighter } from "@lezer/highlight"
import { zig, zigCompletionSources, zigLanguage } from "../lib/index.js"

// "‸" marks the cursor, because "|" is part of Zig.
async function complete(code: string, explicit = false) {
	let pos = code.indexOf("‸")
	let doc = code.slice(0, pos) + code.slice(pos + 1)
	let s = EditorState.create({ doc, selection: { anchor: pos }, extensions: [zig()] })
	ensureSyntaxTree(s, doc.length, 5000)
	s = s.update({}).state
	let context = new CompletionContext(s, pos, explicit)
	let results: CompletionResult[] = []
	for (let source of zigCompletionSources) {
		let r = await source(context)
		if (r) results.push(r)
	}
	return results
}

async function labels(code: string, explicit = false) {
	return (await complete(code, explicit)).flatMap((r) => r.options.map((o) => o.label))
}

describe("keywords and snippets", () => {
	it("offers keywords, types and snippets", async () => {
		let l = await labels("fn f() void {\n    whi‸\n}")
		expect(l).toContain("while")
		expect(l).toContain("usize")
		expect(l).toContain("errdefer")
		expect(l).toContain("test")
		expect(l).toContain("pub fn")
	})

	it("offers nothing in strings and comments", async () => {
		expect(await labels('const s = "wh‸";')).toEqual([])
		expect(await labels("// wh‸")).toEqual([])
	})

	it("offers nothing while a new name is typed", async () => {
		expect(await labels("const coun‸")).toEqual([])
	})
})

describe("builtins", () => {
	it("offers builtins after @", async () => {
		let results = await complete("const x = @int‸")
		let l = results.flatMap((r) => r.options.map((o) => o.label))
		expect(l).toContain("@intCast")
		expect(l).toContain("@import")
		expect(l).not.toContain("while")
		expect(results[0].from).toBe("const x = ".length)
	})
})

describe("std members", () => {
	it("offers std namespaces", async () => {
		let l = await labels('const std = @import("std");\nconst x = std.‸')
		expect(l).toContain("mem")
		expect(l).toContain("ArrayList")
		expect(l).not.toContain("while")
	})

	it("offers std.mem functions", async () => {
		let l = await labels('const std = @import("std");\nconst x = std.mem.‸')
		expect(l).toContain("eql")
		expect(l).toContain("splitScalar")
	})

	it("offers std.fmt, std.ascii, std.math and std.testing functions", async () => {
		expect(await labels("const x = std.fmt.‸")).toContain("parseInt")
		expect(await labels("const x = std.ascii.‸")).toContain("toLower")
		expect(await labels("const x = std.math.‸")).toContain("pow")
		expect(await labels("const x = std.testing.‸")).toContain("expectEqual")
	})

	it("follows aliases", async () => {
		let l = await labels('const std = @import("std");\nconst mem = std.mem;\nconst x = mem.‸')
		expect(l).toContain("trim")
	})

	it("offers ArrayList methods on the type and on a list variable", async () => {
		expect(await labels("var list = std.ArrayList(u8).‸")).toContain("empty")
		let code = "fn f(gpa: std.mem.Allocator) !void {\n    var list: std.ArrayList(u8) = .empty;\n    try list.‸\n}"
		let l = await labels(code)
		expect(l).toContain("append")
		expect(l).toContain("toOwnedSlice")
	})

	it("offers ArrayList methods on a parameter", async () => {
		expect(await labels("fn f(gpa: std.mem.Allocator, list: *std.ArrayList(u8)) !void {\n    list.‸\n}")).toContain("appendSlice")
	})

	it("reads @import(\"std\") directly", async () => {
		expect(await labels('const x = @import("std").mem.‸')).toContain("indexOfScalar")
	})

	it("offers HashMap methods on a map variable", async () => {
		let code = "fn f(gpa: std.mem.Allocator) !void {\n    var map = std.AutoHashMap(u8, u32).init(gpa);\n    map.‸\n}"
		expect(await labels(code)).toContain("getOrPut")
	})
})

describe("struct members", () => {
	let point = "const Point = struct {\n    x: i32,\n    y: i32,\n\n    pub fn init() Point {\n        return .{ .x = 0, .y = 0 };\n    }\n\n    fn len(self: Point) i32 {\n        return self.‸;\n    }\n};\n"

	it("offers fields and methods after self.", async () => {
		let l = await labels(point)
		expect(l).toContain("x")
		expect(l).toContain("init")
	})

	it("offers members after a struct's name", async () => {
		let code = point.replace("self.‸", "self.x") + "const p = Point.‸"
		let l = await labels(code)
		expect(l).toContain("init")
		expect(l).toContain("len")
	})

	it("offers members on a variable of a struct type", async () => {
		let code = point.replace("self.‸", "self.x") + "fn g() void {\n    var p = Point.init();\n    _ = p.‸\n}"
		expect(await labels(code)).toContain("len")
	})

	it("offers enum values", async () => {
		expect(await labels("const Color = enum { red, green };\nconst c = Color.‸")).toEqual(["red", "green"])
	})
})

describe("local names", () => {
	it("offers names in scope", async () => {
		let code = "const limit = 10;\nfn helper() void {}\npub fn total(items: []const u8) u32 {\n    var sum: u32 = 0;\n    for (items) |item| {\n        s‸\n    }\n    return sum;\n}"
		let l = await labels(code)
		for (let name of ["limit", "helper", "total", "items", "sum", "item"]) expect(l).toContain(name)
	})

	it("leaves out names that are out of scope or not declared yet", async () => {
		let code = "fn a(p: u8) void {\n    const early = 1;\n    x‸\n    const late = 2;\n}\nfn b(q: u8) void {\n    for (0..q) |i| {}\n}"
		let l = await labels(code)
		expect(l).toContain("p")
		expect(l).toContain("early")
		expect(l).toContain("b")
		expect(l).not.toContain("late")
		expect(l).not.toContain("q")
		expect(l).not.toContain("i")
	})

	it("offers switch and catch captures", async () => {
		let code = "fn f(v: anyerror!u8) u8 {\n    return v catch |err| e‸;\n}"
		expect(await labels(code)).toContain("err")
		let sw = "fn f(v: u8) u8 {\n    return switch (v) {\n        1...9 => |digit| d‸,\n        else => 0,\n    };\n}"
		expect(await labels(sw)).toContain("digit")
	})

	it("marks struct declarations as types", async () => {
		let results = await complete("const Point = struct {};\nconst p = P‸")
		let option = results.flatMap((r) => r.options).find((o) => o.label == "Point")
		expect(option?.type).toBe("class")
	})
})

describe("highlighting", () => {
	function classes(code: string) {
		let tree = zigLanguage.parser.parse(code)
		let found: Record<string, string> = {}
		highlightTree(tree, classHighlighter, (from, to, cls) => {
			found[code.slice(from, to)] = cls
		})
		return found
	}

	it("tags definitions, calls, types and literals", () => {
		let c = classes('pub fn main(n: u8) !void {\n    const x = foo(1.5) + list.len + s.bar(\'a\');\n    _ = true;\n}')
		expect(c["fn"]).toContain("tok-keyword")
		expect(c["main"]).toContain("tok-definition")
		expect(c["foo"]).toContain("tok-variableName")
		expect(c["bar"]).toContain("tok-propertyName")
		expect(c["len"]).toContain("tok-propertyName")
		expect(c["u8"]).toContain("tok-typeName")
		expect(c["1.5"]).toBe("tok-number")
		expect(c["true"]).toBe("tok-bool")
		expect(c["'a'"]).toBe("tok-string")
	})
})

describe("indentation and folding", () => {
	function state(doc: string) {
		let s = EditorState.create({ doc, extensions: [zig(), indentUnit.of("    ")] })
		ensureSyntaxTree(s, doc.length, 5000)
		return s.update({}).state
	}

	it("indents inside blocks and switches", () => {
		let s = state("fn f(x: u8) u8 {\n    return switch (x) {\n        0 => 1,\n        else => 2,\n    };\n}")
		let context = new IndentContext(s)
		expect(getIndentation(context, s.doc.line(2).from)).toBe(4)
		expect(getIndentation(context, s.doc.line(3).from)).toBe(8)
	})

	it("folds function bodies and struct bodies", () => {
		let s = state("const S = struct {\n    a: u8,\n};\nfn f() void {\n    return;\n}")
		expect(foldable(s, 0, s.doc.line(1).to)).toEqual({ from: s.doc.line(1).to, to: s.doc.line(3).from })
		expect(foldable(s, s.doc.line(4).from, s.doc.line(4).to)).toEqual({ from: s.doc.line(4).to, to: s.doc.line(6).from })
	})
})
