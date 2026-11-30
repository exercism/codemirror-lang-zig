# @exercism/codemirror-lang-zig

This repo gives CodeMirror 6 support for [Zig](https://ziglang.org/). Exercism uses it in the Zig editor on [exercism.org](https://exercism.org). The repo has two packages:

- `@exercism/lezer-zig` (in `packages/lezer-zig`) is the Lezer grammar.
- `@exercism/codemirror-lang-zig` (in `packages/codemirror-lang-zig`) adds highlighting, indentation, folding and completion.

## Install

```sh
npm install @exercism/codemirror-lang-zig
```

This package depends on `@exercism/lezer-zig`, so npm installs that too.

## Usage

```js
import { EditorView, basicSetup } from "codemirror"
import { indentUnit } from "@codemirror/language"
import { zig } from "@exercism/codemirror-lang-zig"

new EditorView({
  extensions: [basicSetup, zig(), indentUnit.of("    ")],
  parent: document.body,
})
```

`zig fmt` indents with 4 spaces, so the editor should set a 4-space indent unit.

## What completion offers

- Keywords, `true`, `false`, `null`, `undefined` and the primitive types.
- Builtins after `@`, such as `@import` and `@intCast`.
- Snippets for functions, structs, enums, unions, error sets, `if`, `while`, `for`, `switch`, `try`, `catch`, `defer` and test blocks.
- Members after `std.`, `std.mem.`, `std.fmt.`, `std.ascii.`, `std.math.`, `std.testing.`, `std.debug.`, `std.sort.`, `std.heap.`, `std.unicode.`, `std.meta.` and `std.enums.`. Completion follows aliases such as `const mem = std.mem;`.
- Methods of `std.ArrayList` and `std.AutoHashMap`, on the type and on variables or parameters declared with those types.
- Fields and methods after `self.`, after the name of a struct or enum declared in the file, and after a variable declared with that type.
- Names declared in the file that are in scope at the cursor: functions, constants, variables, parameters and captures such as `|item|`. In a block, a local is offered after its declaration.

`packages/codemirror-lang-zig/bin/extract-std.py` builds `src/std.ts` from the Zig standard library source. The lists come from Zig 0.17.0 and hold only names and signatures. Deprecated names, such as `std.mem.indexOf`, are still offered, ranked lower.

## Development

```sh
npm install
npm run build
npm test
```

`npm run build` builds `@exercism/lezer-zig` and `@exercism/codemirror-lang-zig`. `npm test` builds both, then runs the tests with bun. The grammar tests are in `packages/lezer-zig/test/cases`, and the completion, highlighting and indentation tests are in `packages/codemirror-lang-zig/test`.

`npm run dev --workspace=codemirror-lang-zig-demo` starts a demo editor.

## Credits

This is a fork of Joel Gustafson's [nDimensional/codemirror-lang-zig](https://github.com/nDimensional/codemirror-lang-zig), which updated the grammar to Zig 0.16. That repo is itself a fork of Matt Mundell's [codemirror-lang-zig](https://git.sr.ht/~mattmundell/codemirror-lang-zig) on SourceHut. Much of the grammar, and most of its tests in `packages/lezer-zig/test/cases` come from Matt Mundell's repo. Both are MIT licensed, and [LICENSE](LICENSE) has both notices.

## Contributing

Please read about how to [contribute to Exercism](https://exercism.org/docs/building).
Be sure to read the Exercism [Code of Conduct](https://exercism.org/docs/using/legal/code-of-conduct).
