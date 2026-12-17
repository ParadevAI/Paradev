import { expect, test } from "bun:test";
import { toolPathStep } from "./fauxToolPaths.ts";

test("the instructions answer reads past a heading inside AGENTS.md", () => {
	const context = {
		messages: [
			{
				role: "system",
				sections: {
					owner:
						"## Your owner's instructions\n\nFile: /agent/AGENTS.md.\n\n## Replying in chats\n\nUse `reply`.\nSign off with KIWI.",
					next: "## Your connected apps\n\nNone.",
				},
			},
		],
	};
	const step = toolPathStep(context, "what do your instructions say", []);
	expect(step?.content).toEqual([
		expect.objectContaining({
			text: "My instructions end with: Sign off with KIWI.",
		}),
	]);
});
