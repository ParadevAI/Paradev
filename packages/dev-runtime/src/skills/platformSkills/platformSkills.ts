import { type StoredSkill, skillsIn } from "../skillFile/skillFile.ts";
import { DEV_SKETCHES_SKILL } from "./devSketches.ts";

/** The skills every Dev has, whatever its owner's plugins. */
export const PLATFORM_SKILLS: StoredSkill[] = skillsIn([
	["skills/dev-sketches/SKILL.md", DEV_SKETCHES_SKILL],
]).map((skill) => ({ ...skill, listed: skill.name !== "dev-sketches" }));
