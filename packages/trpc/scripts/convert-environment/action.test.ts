import { expect, test } from "bun:test";
import { type ActionInput, type ActionKind, decideAction } from "./action";

const savedBox: ActionInput = {
	archived: false,
	sourceKind: "fork",
	sourceRef: "env-golden",
	version: 1,
	region: "iad1",
	regionDrives: { found: true },
	liveTemplateOfGolden: false,
	goldenPresent: true,
	buildRunning: false,
	anyLiveTemplate: false,
};

test.each([
	["a saved box with its golden", {}, "CONVERT"],
	["one saved from a drive", { sourceRef: "tpl-a-b-sfo1" }, "SKIP"],
	["a never-built one", { sourceKind: "image" as const }, "VERSION"],
	[
		"a never-built one already on drives",
		{ sourceKind: "image" as const, version: 2 },
		"SKIP",
	],
	[
		"a never-built one already on drives in a region with none now",
		{
			sourceKind: "image" as const,
			version: 2,
			regionDrives: { found: false },
		},
		"SKIP",
	],
	[
		"a never-built one with a build running",
		{ sourceKind: "image" as const, buildRunning: true },
		"REFUSE",
	],
	[
		"a never-built one an earlier build left a template drive",
		{ sourceKind: "image" as const, anyLiveTemplate: true },
		"REFUSE",
	],
	[
		"a never-built one whose region has no agents drive",
		{ sourceKind: "image" as const, regionDrives: { found: false } },
		"REFUSE",
	],
	[
		"one whose golden has a live template",
		{ liveTemplateOfGolden: true },
		"SKIP",
	],
	[
		"one whose region has no agents drive",
		{ regionDrives: { found: false } },
		"REFUSE",
	],
	["an archived one", { archived: true }, "REFUSE"],
	["one whose golden is gone", { goldenPresent: false }, "REFUSE"],
])("%s: %s", (_, change, kind) => {
	expect(decideAction({ ...savedBox, ...change }).kind).toBe(
		kind as ActionKind,
	);
});
