import { expect, test } from "bun:test";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEV_SKETCHES_SKILL } from "@superset/dev-runtime/skills";
import { APPS_SKILL, writeAppsSkill } from "./apps-skill.ts";

test("the sketches skill is written into the Dev's folder, replacing an edited copy and the old apps skill", () => {
	const agentDir = mkdtempSync(join(tmpdir(), "apps-skill-"));
	mkdirSync(join(agentDir, "skills/dev-apps"), { recursive: true });
	writeFileSync(join(agentDir, "skills/dev-apps/SKILL.md"), "old");
	const path = writeAppsSkill(agentDir);
	expect(path).toBe(join(agentDir, APPS_SKILL));
	const skill = readFileSync(path, "utf8");
	expect(skill).toBe(DEV_SKETCHES_SKILL);
	expect(existsSync(join(agentDir, "skills/dev-apps"))).toBe(false);
	writeFileSync(path, "edited in the box");
	writeAppsSkill(agentDir);
	expect(readFileSync(path, "utf8")).toBe(skill);
});
