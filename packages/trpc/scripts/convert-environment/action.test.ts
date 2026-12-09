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
	["a version-2 environment", { version: 2 }, "SKIP"],
	["a later version", { version: 3 }, "SKIP"],
	["one saved from a drive", { sourceRef: "tpl-a-b-sfo1" }, "SKIP"],
	["a never-built one", { sourceKind: "image" as const }, "MARK"],
	[
		"one whose golden has a live template",
		{ liveTemplateOfGolden: true },
		"MARK",
	],
	["one outside sfo1", { region: "iad1" }, "REFUSE"],
	[
		"a never-built one outside sfo1",
		{ region: "iad1", sourceKind: "image" as const },
		"REFUSE",
	],
	["an archived one", { archived: true, version: 2 }, "REFUSE"],
	["one whose golden is gone", { goldenPresent: false }, "REFUSE"],
	["a saved box with its golden", {}, "CONVERT"],
])("%s: %s", (_, change, kind) => {
	expect(decideAction({ ...savedBox, ...change }).kind).toBe(
		kind as ActionKind,
	);
});
