import { unpackPluginBundle } from "@superset/shared/plugins/bundle";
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

/** Where a turn's skills come from. Nothing here reaches the box. */
export interface SkillStore {
	platformSkills(): StoredSkill[];
	pluginSkills(input: {
		plugin: string;
		version: string;
	}): Promise<StoredSkill[]>;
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
	const bundles = new Map<string, Promise<StoredSkill[]>>();
	const readPlugin = async (plugin: string, version: string) => {
		const bundle = await input.readPluginBundle(plugin, version);
		if (!bundle) throw new MissingPluginBundle(plugin, version);
		const decoder = new TextDecoder();
		return skillsIn(
			[...unpackPluginBundle(bundle).files].map(([path, data]) => [
				path,
				decoder.decode(data),
			]),
		);
	};
	return {
		platformSkills: () => input.platform ?? PLATFORM_SKILLS,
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
