import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./juniper.ts";
import { linear } from "./linear.ts";

export const connectCard: EvalCase = {
	name: "a connect card for an app the owner has not connected",
	dev: juniper({ apps: [linear(false)] }),
	turns: [
		{
			says: "What's open in Linear?",
			model: [
				{ calls: [{ tool: "tool_search", args: { query: "linear" } }] },
				{ calls: [{ tool: "mcp__plugin_linear__authenticate", args: {} }] },
			],
			expect: {
				state: "asked",
				tools: ["tool_search", "mcp__plugin_linear__authenticate"],
				notTools: ["reply"],
				toolResults: [
					{
						tool: "mcp__plugin_linear__authenticate",
						includes: "now has a card in the chat",
						isError: false,
					},
				],
				connectCards: ["Linear"],
			},
		},
	],
};
