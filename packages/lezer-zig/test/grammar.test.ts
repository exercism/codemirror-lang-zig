import { describe, it } from "bun:test"
import { fileTests } from "@lezer/generator/test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { parser } from "../lib/index.js"

// Most of these cases come from mattmundell's codemirror-lang-zig tests.
const caseDir = join(import.meta.dir, "cases")

for (const file of readdirSync(caseDir).filter((f) => f.endsWith(".txt"))) {
	describe(file.replace(/\.txt$/, ""), () => {
		for (const { name, run } of fileTests(readFileSync(join(caseDir, file), "utf8"), file)) {
			it(name, () => run(parser))
		}
	})
}
