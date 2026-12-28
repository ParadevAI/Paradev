import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DEV_SKETCHES_SKILL } from "@superset/dev-runtime/skills";

/** Where the skill lives in the box, relative to the Dev's folder. */
export const APPS_SKILL = "skills/dev-sketches/SKILL.md";
/** Where it lived when sketches were apps; removed so a Dev never reads two. */
const OLD_APPS_SKILL_DIR = "skills/dev-apps";

/** Writes the sketches skill into the Dev's folder, replacing whatever is there. */
export function writeAppsSkill(agentDir: string) {
	rmSync(join(agentDir, OLD_APPS_SKILL_DIR), { recursive: true, force: true });
	const path = join(agentDir, APPS_SKILL);
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, DEV_SKETCHES_SKILL);
	return path;
}
