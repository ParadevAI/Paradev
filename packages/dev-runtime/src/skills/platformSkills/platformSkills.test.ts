import { expect, test } from "bun:test";
import type {
	ExtensionAPI,
	ToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { loadSkillExtension } from "../loadSkill/loadSkill.ts";
import { buildSkillIndex } from "../skillIndex/skillIndex.ts";
import { createSkillStore } from "../skillStore/skillStore.ts";
import { DEV_SKETCHES_SKILL } from "./devSketches.ts";

test("the sketches skill says what a Dev needs to draw one", () => {
	const skill = DEV_SKETCHES_SKILL;
	expect(skill).toStartWith("---\nname: dev-sketches\ndescription: ");
	for (const must of [
		"--dev-safe-bottom",
		"var(--dev-chart-1)",
		"dev-layout",
		"16 px",
		"44 × 44",
		"subscribe(",
		"export default function",
		"dev file share",
		"dev sketch preview",
		"## When to sketch",
		"Lead with the point",
		"dev sketch save",
		"dev sketch unsave <id>",
		"dev sketch delete <id>",
		"confirm",
		'"unsaved"',
		"--width 390",
		"Read the screenshot",
		'"unavailable"',
		"dev.agent.ask(question)",
		'"no_agent"',
		"dev.ui.setActions",
		"dev.ui.confirm",
		"dev.ui.pick",
		"never draws its own title bar",
	]) {
		expect(skill).toContain(must);
	}
});

test("a function turn lists the sketches skill and loads it with load_skill", async () => {
	const store = createSkillStore({
		readPluginBundle: async () => null,
		devFiles: {},
	});
	const index = await buildSkillIndex({ store, plugins: [] });
	expect(index).toEqual([
		{
			name: "dev-sketches",
			description:
				"How to draw Dev sketches (charts, comparisons, plans, diagrams, tools) that read at a glance in the chat and feel native on iPhone, iPad and the Mac. Read it before you sketch, or write or change a saved sketch.",
			version: null,
			source: "platform",
		},
	]);
	let tool: ToolDefinition | undefined;
	loadSkillExtension({ index, store })({
		registerTool: (t: ToolDefinition) => void (tool = t),
	} as unknown as ExtensionAPI);
	const result = await tool!.execute(
		"call-1",
		{ name: "dev-sketches" } as never,
		undefined,
		undefined,
		{} as never,
	);
	expect((result.content[0] as { text: string }).text).toEndWith(
		DEV_SKETCHES_SKILL,
	);
});
