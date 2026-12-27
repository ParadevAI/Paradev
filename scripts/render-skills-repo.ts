#!/usr/bin/env bun
import path from "node:path";
import { renderSkillsRepo } from "../packages/cli/src/lib/plugins/skills-repo";

const out = process.argv[2];
if (!out) {
	console.error("usage: bun scripts/render-skills-repo.ts <output-dir>");
	process.exit(1);
}
const files = renderSkillsRepo(path.resolve(import.meta.dir, ".."), out);
console.log(`Rendered ${files.length} files into ${out}`);
