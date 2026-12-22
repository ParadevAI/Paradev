import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { linear } from "./utils/linear/index.ts";

export const appTool: EvalCase = {
	name: "an app tool through a deferred MCP server",
	dev: juniper({ apps: [linear(true)] }),
	turns: [
		{
			says: "What's open in Linear?",
			model: [
				{ calls: [{ tool: "tool_search", args: { query: "linear issues" } }] },
				{ calls: [{ tool: "mcp__plugin_linear__list_issues", args: {} }] },
				{
					calls: [
						{
							tool: "reply",
							args: { text: "Two are open: ENG-1 and ENG-2. — Juniper" },
						},
					],
				},
				{ text: "" },
			],
			expect: {
				state: "done",
				tools: ["tool_search", "mcp__plugin_linear__list_issues", "reply"],
				toolResults: [
					{ tool: "tool_search", includes: "list_issues" },
					{
						tool: "mcp__plugin_linear__list_issues",
						includes: "ENG-2 Ship the evals",
						isError: false,
					},
				],
				replies: ["ENG-1 and ENG-2"],
				boxUsed: false,
			},
		},
	],
};
