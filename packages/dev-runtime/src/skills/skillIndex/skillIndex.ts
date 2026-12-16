import type { PluginRef } from "../pluginReader/pluginReader.ts";
import type { SkillStore } from "../skillStore/skillStore.ts";

export interface SkillEntry {
	name: string;
	description: string;
	/** The plugin's released version; null for the platform's own skills and the Dev's. */
	version: string | null;
	source: "platform" | "plugin" | "dev";
	/** The plugin the skill comes from, and its marketplace, when `source` is "plugin". */
	plugin?: string;
	marketplace?: string;
}

/**
 * The turn's skills, built once at its first step and kept for all its steps, so a newer plugin version applies from
 * the next turn. Platform skills come first, then plugins', then the Dev's own; a name already listed is left out.
 */
export async function buildSkillIndex(input: {
	store: SkillStore;
	/** The owner's plugins the Dev may use, as installed. A first-party plugin is listed at its shipped version. */
	plugins: PluginRef[];
}): Promise<SkillEntry[]> {
	const plugins = await Promise.all(
		input.plugins.map(async (plugin) => {
			const { version, skills } = await input.store.pluginSkills({
				plugin: plugin.name,
				marketplace: plugin.marketplace,
				version: plugin.version,
			});
			return skills.map(
				(skill): SkillEntry => ({
					name: skill.name,
					description: skill.description,
					version,
					source: "plugin",
					plugin: plugin.name,
					marketplace: plugin.marketplace,
				}),
			);
		}),
	);
	const entries: SkillEntry[] = [
		...input.store.platformSkills().map(
			(skill): SkillEntry => ({
				name: skill.name,
				description: skill.description,
				version: null,
				source: "platform",
			}),
		),
		...plugins.flat(),
		...input.store.devSkills().map(
			(skill): SkillEntry => ({
				name: skill.name,
				description: skill.description,
				version: null,
				source: "dev",
			}),
		),
	];
	const seen = new Set<string>();
	return entries.filter(
		(entry) => !seen.has(entry.name) && seen.add(entry.name),
	);
}

/** Where a skill's files are in the box. */
export const skillFolder = (name: string) => `~/.agents/skills/${name}`;

/** The prompt's list of the turn's skills; empty when it has none. */
export function skillsPrompt(index: SkillEntry[]): string[] {
	if (index.length === 0) return [];
	return [
		`## Skills
Each skill is a short guide to one kind of work. Before you do work a skill covers, load it with the \`load_skill\` tool and follow it. Its files are in ${skillFolder("<name>")} in your box.
${index.map((skill) => `- ${skill.name}: ${skill.description}`).join("\n")}`,
	];
}
