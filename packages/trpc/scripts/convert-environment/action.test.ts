import { expect, test } from "bun:test";
import { type ActionInput, type ActionKind, decideAction } from "./action";

const savedBox: ActionInput = {
	archived: false,
	version: 1,
	sourceKind: "fork",
	sourceRef: "env-golden",
	region: "sfo1",
	liveTemplateOfGolden: false,
	goldenPresent: true,
};

test.each([
	["a saved box with its golden", {}, "CONVERT"],
	["a saved box the fill marked version 2", { version: 2 }, "CONVERT"],
	["one saved from a drive", { sourceRef: "tpl-a-b-sfo1", version: 2 }, "SKIP"],
	["a never-built one", { sourceKind: "image" as const }, "MARK"],
	[
		"a never-built one at version 2",
		{ sourceKind: "image" as const, version: 2 },
		"SKIP",
	],
	[
		"one whose golden has a live template",
		{ liveTemplateOfGolden: true },
		"MARK",
	],
	["the same at version 2", { liveTemplateOfGolden: true, version: 2 }, "SKIP"],
	["one outside sfo1", { region: "iad1" }, "REFUSE"],
	["an archived one", { archived: true }, "REFUSE"],
	["one whose golden is gone", { goldenPresent: false, version: 2 }, "REFUSE"],
])("%s: %s", (_, change, kind) => {
	expect(decideAction({ ...savedBox, ...change }).kind).toBe(
		kind as ActionKind,
	);
});
