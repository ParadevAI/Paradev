import { readFile } from "node:fs/promises";
import path from "node:path";
import { SUPERSET_MANAGED_SKILLS } from "@superset/shared/plugins";

const MCP_SKILL_URL =
	"https://raw.githubusercontent.com/paradevai/skills/main/skills/superset-mcp/SKILL.md";
const MCP_SKILL_NAME = "superset-mcp";
const LEGACY_PREFIX = "superset-";

export const BUNDLED_SKILLS_DIR = path.join(
	process.cwd(),
	"../../plugins/superset/skills",
);

const BUNDLED_NAMES: readonly string[] = SUPERSET_MANAGED_SKILLS.map(
	(skill) => skill.name,
);

export const SKILL_NAMES: readonly string[] = [
	...BUNDLED_NAMES,
	MCP_SKILL_NAME,
];

export function isSkillName(value: string): boolean {
	return SKILL_NAMES.includes(value);
}

/** The bundled skill an old `superset-<name>` URL now lives under, if any. */
export function legacySkillTarget(value: string): string | null {
	if (!value.startsWith(LEGACY_PREFIX)) return null;
	const name = value.slice(LEGACY_PREFIX.length);
	return BUNDLED_NAMES.includes(name) ? name : null;
}

export async function fetchSkill(name: string): Promise<string | null> {
	if (BUNDLED_NAMES.includes(name)) {
		return readFile(
			path.join(BUNDLED_SKILLS_DIR, name, "SKILL.md"),
			"utf-8",
		).catch(() => null);
	}
	if (name !== MCP_SKILL_NAME) return null;
	const response = await fetch(MCP_SKILL_URL, { next: { revalidate: 3600 } });
	if (!response.ok) {
		return null;
	}
	return response.text();
}
