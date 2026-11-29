# @exercism/lezer-zig

This package is a [Lezer](https://lezer.codemirror.net/) grammar for [Zig](https://ziglang.org/). It is used by [`@exercism/codemirror-lang-zig`](https://www.npmjs.com/package/@exercism/codemirror-lang-zig), which adds highlighting, indentation, folding and completion for CodeMirror 6.

## Install

```sh
npm install @exercism/lezer-zig
```

## Usage

```js
import { parser } from "@exercism/lezer-zig"

const tree = parser.parse("const x: u8 = 1;")
```

The source, tests and credits are in [exercism/codemirror-lang-zig](https://github.com/exercism/codemirror-lang-zig).
