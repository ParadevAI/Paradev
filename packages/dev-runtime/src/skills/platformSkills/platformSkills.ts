import { type StoredSkill, skillsIn } from "../skillFile/skillFile.ts";
import { DEV_SKETCHES_SKILL } from "./devSketches.ts";

// dev-sketches is not listed while the box prompt still says sketches are not available.
export const PLATFORM_SKILLS: StoredSkill[] = skillsIn([
	["skills/dev-sketches/SKILL.md", DEV_SKETCHES_SKILL],
]).map((skill) => ({ ...skill, listed: skill.name !== "dev-sketches" }));
