import { unpackPluginBundle } from "@superset/shared/plugins/bundle";

/** One skill's SKILL.md, with the name and description from its front matter. */
export interface StoredSkill {
	name: string;
	description: string;
	text: string;
}

/** Where a turn's skills come from. Nothing here reaches the box. */
export interface SkillStore {
	platformSkills(): StoredSkill[];
	pluginSkills(input: {
		plugin: string;
		version: string;
	}): Promise<StoredSkill[]>;
	devSkills(): StoredSkill[];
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
		if (folder) skills.push({ ...skillFrontMatter(folder, text), text });
	}
	return skills.sort((a, b) => a.name.localeCompare(b.name));
}

export function createSkillStore(input: {
	platform: StoredSkill[];
	/** A plugin's packed bundle at one version from the bundle store; null when there is none. */
	readPluginBundle(plugin: string, version: string): Promise<Uint8Array | null>;
	/** The database copy of the Dev's own `/agent/skills`, by path under `/agent`. */
	devFiles: Record<string, string>;
}): SkillStore {
	const bundles = new Map<string, Promise<StoredSkill[]>>();
	const readPlugin = async (plugin: string, version: string) => {
		const bundle = await input.readPluginBundle(plugin, version);
		if (!bundle)
			throw new Error(
				`The ${plugin} plugin has no bundle at version ${version}`,
			);
		const decoder = new TextDecoder();
		return skillsIn(
			[...unpackPluginBundle(bundle).files].map(([path, data]) => [
				path,
				decoder.decode(data),
			]),
		);
	};
	return {
		platformSkills: () => input.platform,
		pluginSkills({ plugin, version }) {
			const key = `${plugin}@${version}`;
			let skills = bundles.get(key);
			if (!skills) {
				skills = readPlugin(plugin, version);
				skills.catch(() => bundles.delete(key));
				bundles.set(key, skills);
			}
			return skills;
		},
		devSkills: () => skillsIn(Object.entries(input.devFiles)),
	};
}
