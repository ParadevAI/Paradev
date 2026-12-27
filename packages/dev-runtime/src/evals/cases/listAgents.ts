import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, loadTool, replyAndEnd } from "./utils/script/index.ts";

export const listAgents: EvalCase = {
	name: "list_agents lists the chat's agents",
	dev: juniper(),
	turns: [
		{
			says: "Research flights and plan the week, then tell me what's running.",
			model: [
				call("agent", {
					description: "flights to Goa",
					prompt: "Find flights to Goa.",
					name: "flights",
				}),
				call("agent", {
					description: "the week plan",
					prompt: "Plan the week.",
					subagent_type: "planner",
				}),
				loadTool("list agents"),
				call("list_agents", {}),
				...replyAndEnd("Two agents are working. — Juniper"),
			],
			expect: {
				state: "done",
				toolResults: [
					{
						tool: "list_agents",
						includes:
							"· planner · working in the background · started 0 s ago · the week plan\n- flights (",
						isError: false,
					},
				],
				jobs: ["flights to Goa", "the week plan"],
			},
		},
	],
};
