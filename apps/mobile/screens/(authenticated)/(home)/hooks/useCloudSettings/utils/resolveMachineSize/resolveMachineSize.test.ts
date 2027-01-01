import { expect, test } from "bun:test";
import { resolveMachineSize } from "./resolveMachineSize";

const base = {
	offered: ["small", "medium", "large"] as const,
	saved: null,
	environmentSize: null,
	planDefault: "medium" as const,
};

test.each([
	["the plan's default", {}, "medium", null],
	["the environment's size", { environmentSize: "large" }, "large", null],
	["a saved pick", { saved: "small" }, "small", "small"],
	[
		"a saved pick that is now the default",
		{ saved: "large", environmentSize: "large" },
		"large",
		null,
	],
	["a saved pick the plan dropped", { saved: "2xlarge" }, "medium", null],
	[
		"a saved pick before the sizes load",
		{ offered: [], saved: "small" },
		"small",
		"small",
	],
	["nothing known yet", { offered: [] }, null, null],
] as const)("%s", (_, given, size, picked) => {
	const { offered, ...rest } = { ...base, ...given };
	expect(resolveMachineSize({ ...rest, offered: [...offered] })).toEqual({
		size,
		picked,
	});
});
