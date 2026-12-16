import { PLATFORM_SKILLS } from "../platformSkills/platformSkills.ts";
import type { PluginReader, ReadPlugin } from "../pluginReader/pluginReader.ts";
import { type StoredSkill, skillsIn } from "../skillFile/skillFile.ts";

export class MissingPluginBundle extends Error {
	constructor(
		readonly plugin: string,
		readonly version: string,
	) {
		super(`The ${plugin} plugin has no bundle at version ${version}`);
	}
}

/** One skill's files, by path inside its folder. */
export interface SkillTree {
	files: Map<string, Uint8Array>;
	executable: Set<string>;
}

export interface PluginSkillsInput {
	plugin: string;
	marketplace: string;
	version: string;
}

/** Where a turn's skills come from. Nothing here reaches the box. */
export interface SkillStore {
	platformSkills(): StoredSkill[];
	/** A plugin's skills, and the version they are at, which wins over the installed one. */
	pluginSkills(input: PluginSkillsInput): Promise<{
		version: string;
		skills: StoredSkill[];
	}>;
	/** The files of one plugin skill's folder. */
	pluginSkillTree(
		input: PluginSkillsInput & { folder: string },
	): Promise<SkillTree>;
	devSkills(): StoredSkill[];
}

export function createSkillStore(input: {
	/** The platform's skills; PLATFORM_SKILLS unless a test gives others. */
	platform?: StoredSkill[];
	/** Reads a plugin's files, as createPluginReader does. */
	readPlugin: PluginReader;
	/** The database copy of the Dev's own `/agent/skills`, by path under `/agent`. */
	devFiles: Record<string, string>;
}): SkillStore {
	const trees = new Map<string, Promise<ReadPlugin>>();
	const readPlugin = async ({
		plugin,
		marketplace,
		version,
	}: PluginSkillsInput) => {
		const read = await input.readPlugin({ name: plugin, marketplace, version });
		if (!read) throw new MissingPluginBundle(plugin, version);
		return read;
	};
	const pluginTree = (plugin: PluginSkillsInput) => {
		const key = `${plugin.marketplace}/${plugin.plugin}@${plugin.version}`;
		let tree = trees.get(key);
		if (!tree) {
			tree = readPlugin(plugin);
			tree.catch(() => trees.delete(key));
			trees.set(key, tree);
		}
		return tree;
	};
	return {
		platformSkills: () => input.platform ?? PLATFORM_SKILLS,
		async pluginSkills(plugin) {
			const { version, tree } = await pluginTree(plugin);
			const decoder = new TextDecoder();
			return {
				version,
				skills: skillsIn(
					[...tree.files].map(([path, data]) => [path, decoder.decode(data)]),
				),
			};
		},
		async pluginSkillTree({ folder, ...plugin }) {
			const { tree } = await pluginTree(plugin);
			const prefix = `skills/${folder}/`;
			const skill: SkillTree = { files: new Map(), executable: new Set() };
			for (const [path, data] of tree.files) {
				if (!path.startsWith(prefix)) continue;
				const inner = path.slice(prefix.length);
				skill.files.set(inner, data);
				if (tree.executable.has(path)) skill.executable.add(inner);
			}
			if (!skill.files.has("SKILL.md"))
				throw new Error(
					`The ${plugin.plugin} plugin has no skill folder ${folder} at version ${plugin.version}`,
				);
			return skill;
		},
		devSkills: () => skillsIn(Object.entries(input.devFiles)),
	};
}
