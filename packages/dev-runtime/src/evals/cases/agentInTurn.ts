import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, replyAndEnd } from "./utils/script/index.ts";

export const agentInTurn: EvalCase = {
	name: "an agent kept in the turn: the step waits and the next step gets its result",
	dev: juniper(),
	turns: [
		{
			says: "Plan my week, I'm waiting.",
			model: [
				call("agent", {
					description: "the week plan",
					prompt: "Plan Alice's week.",
					subagent_type: "planner",
					run_in_background: false,
					name: "plan",
				}),
				{ text: "1. Book the dentist." },
				...replyAndEnd("Your plan: book the dentist. — Juniper", [
					"1. Book the dentist.",
					"`send_message` to it for a follow-up",
				]),
			],
			expect: {
				state: "done",
				steps: 2,
				tools: ["agent", "reply"],
				toolResults: [
					{
						tool: "agent",
						includes: "(planner) is working in this turn",
						isError: false,
					},
				],
				helperSaw: ["Task: Plan Alice's week."],
			},
		},
	],
};
