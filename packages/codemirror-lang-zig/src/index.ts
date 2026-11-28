import {
	LRLanguage,
	indentNodeProp,
	continuedIndent,
	delimitedIndent,
	foldNodeProp,
	foldInside,
	LanguageSupport,
} from "@codemirror/language"

import { parser } from "@exercism/lezer-zig"

import { zigCompletionSources } from "./complete.js"

export {
	keywords,
	snippets,
	builtinCompletionSource,
	localCompletionSource,
	memberCompletionSource,
	zigCompletionSources,
} from "./complete.js"

export const zigLanguage = LRLanguage.define({
	name: "zig",
	parser: parser.configure({
		props: [
			indentNodeProp.add({
				"InitList Block ErrBlock SwitchBlock ContainerBlock": delimitedIndent({ closing: "}" }),
				"ParamDeclList FnCallArgs": delimitedIndent({ closing: ")", align: true }),
				AsmParams: delimitedIndent({ closing: ")", align: false }),
				"AsmOutList AsmInList AsmClobList": (context) => context.baseIndent + 2, // ': '
				SwitchProng: (context) => context.baseIndent + context.unit,
				IfStatement: continuedIndent({ except: /^\s*({|else\b)/ }),
				MultiStringLiteral: continuedIndent(),
				WhileStatement: continuedIndent(),
			}),
			foldNodeProp.add({
				"InitList Block ErrBlock SwitchBlock ContainerBlock ParamDeclList FnCallArgs AsmParams": foldInside,
			}),
		],
	}),
	languageData: {
		commentTokens: { line: "//" },
		closeBrackets: { brackets: ["(", "[", "{", "'", '"'] },
		indentOnInput: /^\s*(?:\{|\})$/,
	},
})

/// Zig support, with highlighting, indentation, folding and completion.
export function zig() {
	return new LanguageSupport(
		zigLanguage,
		zigCompletionSources.map((autocomplete) => zigLanguage.data.of({ autocomplete })),
	)
}
