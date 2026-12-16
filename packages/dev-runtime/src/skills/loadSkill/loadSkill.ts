import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import type { StoredSkill } from "../skillFile/skillFile.ts";
import { type SkillEntry, skillFolder } from "../skillIndex/skillIndex.ts";
import type { SkillStore } from "../skillStore/skillStore.ts";

const LoadSkillParams = Type.Object({
	name: Type.String({
		description: "The skill's name, as the Skills list names it",
	}),
});

async function stored(
	store: SkillStore,
	entry: SkillEntry,
): Promise<StoredSkill[]> {
	if (entry.source === "platform") return store.platformSkills();
	if (entry.source === "dev") return store.devSkills();
	if (!entry.plugin || !entry.marketplace || !entry.version)
		throw new Error(`The skill ${entry.name} names no plugin version`);
	const { skills } = await store.pluginSkills({
		plugin: entry.plugin,
		marketplace: entry.marketplace,
		version: entry.version,
	});
	return skills;
}

/**
 * The `load_skill` tool: a skill's SKILL.md from the store, at the version in the turn's index, with the folder its
 * files are in. It reads the store only, so loading a skill never starts the box.
 */
export function loadSkillExtension(options: {
	index: SkillEntry[];
	store: SkillStore;
}) {
	return (pi: ExtensionAPI) => {
		pi.registerTool({
			name: "load_skill",
			label: "Load skill",
			description:
				"Load one of your skills by name: its guide, and the folder its scripts and files are in.",
			promptSnippet: "Load a skill's guide by name",
			parameters: LoadSkillParams,
			async execute(_toolCallId, params) {
				const name = params.name.trim();
				const entry = options.index.find((skill) => skill.name === name);
				if (!entry) {
					const names = options.index.map((skill) => skill.name).join(", ");
					throw new Error(
						`There is no skill named "${name}". Your skills: ${names || "none"}.`,
					);
				}
				const skill = (await stored(options.store, entry)).find(
					(found) => found.name === name,
				);
				if (!skill)
					throw new Error(
						`The skill ${name} is not in its ${entry.source} source any more`,
					);
				const folder = skillFolder(name);
				return {
					content: [
						{
							type: "text" as const,
							text: `Skill ${name}. Its files are in ${folder}.\n\n${skill.text}`,
						},
					],
					details: { folder },
				};
			},
		});
	};
}
