import {
	type PluginTree,
	unpackPluginBundle,
} from "@superset/shared/plugins/bundle";
import { PLATFORM_SKILLS } from "../platformSkills/platformSkills.ts";
import { type StoredSkill, skillsIn } from "../skillFile/skillFile.ts";

/** The bundle store has no bundle for the plugin at that version. */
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

/** Where a turn's skills come from. Nothing here reaches the box. */
export interface SkillStore {
	platformSkills(): StoredSkill[];
	pluginSkills(input: {
		plugin: string;
		version: string;
	}): Promise<StoredSkill[]>;
	/** The files of one plugin skill's folder, at one version. */
	pluginSkillTree(input: {
		plugin: string;
		version: string;
		folder: string;
	}): Promise<SkillTree>;
	devSkills(): StoredSkill[];
}

export function createSkillStore(input: {
	/** The platform's skills; PLATFORM_SKILLS unless a test gives others. */
	platform?: StoredSkill[];
	/** A plugin's packed bundle at one version from the bundle store; null when there is none. */
	readPluginBundle(plugin: string, version: string): Promise<Uint8Array | null>;
	/** The database copy of the Dev's own `/agent/skills`, by path under `/agent`. */
	devFiles: Record<string, string>;
}): SkillStore {
	const trees = new Map<string, Promise<PluginTree>>();
	const readPlugin = async (plugin: string, version: string) => {
		const bundle = await input.readPluginBundle(plugin, version);
		if (!bundle) throw new MissingPluginBundle(plugin, version);
		return unpackPluginBundle(bundle);
	};
	const pluginTree = (plugin: string, version: string) => {
		const key = `${plugin}@${version}`;
		let tree = trees.get(key);
		if (!tree) {
			tree = readPlugin(plugin, version);
			tree.catch(() => trees.delete(key));
			trees.set(key, tree);
		}
		return tree;
	};
	return {
		platformSkills: () => input.platform ?? PLATFORM_SKILLS,
		async pluginSkills({ plugin, version }) {
			const decoder = new TextDecoder();
			return skillsIn(
				[...(await pluginTree(plugin, version)).files].map(([path, data]) => [
					path,
					decoder.decode(data),
				]),
			);
		},
		async pluginSkillTree({ plugin, version, folder }) {
			const tree = await pluginTree(plugin, version);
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
					`The ${plugin} plugin has no skill folder ${folder} at version ${version}`,
				);
			return skill;
		},
		devSkills: () => skillsIn(Object.entries(input.devFiles)),
	};
}
