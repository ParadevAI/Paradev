import { expect, test } from "bun:test";
import { newSessionMenuItems } from "./newSessionMenuItems";

const subtitleOf = (config: { label: string }) => `${config.label} default`;

const claude = {
	id: "c1",
	presetId: "claude",
	launchPresetId: "claude",
	iconId: null,
	label: "Claude",
	order: 0,
};

test("with no agents known, + has no menu", () => {
	expect(newSessionMenuItems(undefined, subtitleOf)).toBeNull();
	expect(newSessionMenuItems([], subtitleOf)).toBeNull();
});

test("each agent keeps its order, draws its own icon and says what it starts", () => {
	const custom = { ...claude, id: "c2", iconId: "codex", label: "Mine" };
	const items = newSessionMenuItems([claude, custom], subtitleOf);
	expect(
		items?.map((item) => [item.config.id, item.iconAgentId, item.subtitle]),
	).toEqual([
		["c1", "claude", "Claude default"],
		["c2", "codex", "Mine default"],
	]);
});
