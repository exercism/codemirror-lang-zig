# @exercism/codemirror-lang-zig

This package gives CodeMirror 6 support for [Zig](https://ziglang.org/): highlighting, indentation, folding and completion. It is used by the editor on [Exercism](https://exercism.org).

## Install

```sh
npm install @exercism/codemirror-lang-zig
```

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

The source, tests and credits are in [exercism/codemirror-lang-zig](https://github.com/exercism/codemirror-lang-zig).
