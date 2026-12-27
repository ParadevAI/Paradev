export interface StoredSkill {
	name: string;
	/** The skill's folder under `skills/`. */
	folder: string;
	description: string;
	text: string;
	/** False leaves it out of a turn's skill index; the store still has it. */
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
		new RegExp(`^${key}:[ \\t]*(.*?)\\r?$`, "m")
			.exec(block)?.[1]
			?.trim()
			.replace(/^["']|["']$/g, "");
	return {
		name: field("name") || folder,
		description: field("description") ?? "",
	};
}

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
