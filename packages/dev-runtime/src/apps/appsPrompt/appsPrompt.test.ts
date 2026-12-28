import { expect, test } from "bun:test";
import { appsPrompt } from "./appsPrompt.ts";

test("each app is listed with its tools and accounts, and no app gives no section", () => {
	expect(appsPrompt([])).toEqual([]);
	expect(
		appsPrompt([
			{
				name: "plugin-linear",
				displayName: "Linear",
				description: "your owner's Linear.",
				accounts: ["Owner"],
			},
		]),
	).toEqual([
		"## Your connected apps\n\n" +
			"- Linear (`plugin-linear`, tools `mcp__plugin_linear__*`): your owner's Linear.\n" +
			"  - Connected accounts: Owner",
	]);
});
