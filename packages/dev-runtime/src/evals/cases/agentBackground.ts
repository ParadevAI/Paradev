import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, replyAndEnd } from "./utils/script/index.ts";

export const agentBackground: EvalCase = {
	name: "an agent in the background ends with a notice",
	dev: juniper(),
	turns: [
		{
			says: "Find me the cheapest flights to Goa.",
			model: [
				call("agent", {
					description: "flights to Goa",
					prompt: "Find the cheapest flights to Goa in May.",
					name: "flights",
				}),
				...replyAndEnd("Looking into it. — Juniper"),
			],
			helpers: [{ text: "Cheapest: the 12th, 180 EUR." }],
			expect: {
				state: "done",
				tools: ["agent", "reply"],
				toolResults: [
					{
						tool: "agent",
						includes: "(researcher) is working in the background",
						isError: false,
					},
				],
				jobs: ["flights to Goa"],
				helperSaw: ["Task: Find the cheapest flights to Goa in May."],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("The 12th is cheapest, 180 EUR. — Juniper"),
			expect: {
				state: "done",
				input: [
					"<task-type>agent</task-type>",
					"<status>completed</status>",
					'<summary>Agent "flights to Goa" finished</summary>',
					"<result>Cheapest: the 12th, 180 EUR.</result>",
					"<usage>1 steps",
				],
				replies: ["The 12th is cheapest"],
			},
		},
	],
};
