/** One skill's SKILL.md, with the name and description from its front matter. */
export interface StoredSkill {
	name: string;
	/** The skill's folder under `skills/`. */
	folder: string;
	description: string;
	text: string;
	/** Whether a turn's skill index lists it; a skill not listed stays in the store. Listed unless false. */
	listed?: boolean;
}

const SKILL_PATH = /^skills\/([^/]+)\/SKILL\.md$/;

/** A SKILL.md's name and description, as the plugin marketplace reads them: the folder name when it has no name. */
export function skillFrontMatter(
	folder: string,
	text: string,
): { name: string; description: string } {
	const block = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? "";
	const field = (key: string) =>
		new RegExp(`^${key}:\\s*(.*)$`, "m")
			.exec(block)?.[1]
			?.trim()
			.replace(/^["']|["']$/g, "");
	return {
		name: field("name") || folder,
		description: field("description") ?? "",
	};
}

/** The skills among files keyed by their path in a skill tree (`skills/<name>/SKILL.md`), sorted by name. */
export function skillsIn(
	files: Iterable<[path: string, text: string]>,
): StoredSkill[] {
	const skills: StoredSkill[] = [];
	for (const [path, text] of files) {
		const folder = SKILL_PATH.exec(path)?.[1];
		if (folder)
			skills.push({ ...skillFrontMatter(folder, text), folder, text });
	}
	return skills.sort((a, b) => a.name.localeCompare(b.name));
}
