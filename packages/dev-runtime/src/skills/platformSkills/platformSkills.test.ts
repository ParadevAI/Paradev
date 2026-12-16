import { expect, test } from "bun:test";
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

test("the sketches skill stays in the store but a function turn's index does not list it", async () => {
	const store = createSkillStore({
		readPluginBundle: async () => null,
		devFiles: {},
	});
	expect(store.platformSkills().map((skill) => skill.name)).toEqual([
		"dev-sketches",
	]);
	expect(store.platformSkills()[0]?.text).toBe(DEV_SKETCHES_SKILL);
	expect(await buildSkillIndex({ store, plugins: [] })).toEqual([]);
});
