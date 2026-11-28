import { describe, expect, test } from "bun:test";
import { SUPERSET_MANAGED_SKILLS } from "@superset/shared/plugins";
import matter from "gray-matter";
import { fetchSkill, legacySkillTarget, SKILL_NAMES } from "./skills-source";

describe("agent skills source", () => {
	test("lists every bundled skill under its folder name, plus superset-mcp", () => {
		expect(SKILL_NAMES).toEqual([
			...SUPERSET_MANAGED_SKILLS.map((skill) => skill.name),
			"superset-mcp",
		]);
	});

	test("serves each bundled skill with its own frontmatter name", async () => {
		for (const { name } of SUPERSET_MANAGED_SKILLS) {
			const content = await fetchSkill(name);
			expect(content === null ? null : matter(content).data.name).toBe(name);
		}
	});

	test("an old superset-<name> URL points at the bundled skill", () => {
		expect(legacySkillTarget("superset-orchestrate")).toBe("orchestrate");
		expect(legacySkillTarget("superset-browser")).toBe("browser");
	});

	test("superset-mcp and unknown names are not redirected", async () => {
		expect(legacySkillTarget("superset-mcp")).toBeNull();
		expect(legacySkillTarget("superset-ghost")).toBeNull();
		expect(legacySkillTarget("orchestrate")).toBeNull();
		expect(await fetchSkill("superset-orchestrate")).toBeNull();
	});
});
