import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";

export const stepBudget: EvalCase = {
	name: "the step budget ends a step and the next step goes on",
	dev: juniper({ files: { "notes/todo.txt": "buy milk\n" } }),
	turns: [
		{
			says: "What's on my list?",
			stepBudgetMs: 1,
			// Each step's budget is spent after one tool round: bash, then reply, then the final answer.
			model: [
				{ calls: [{ tool: "bash", args: { command: "cat notes/todo.txt" } }] },
				{ calls: [{ tool: "reply", args: { text: "Buy milk. — Juniper" } }] },
				{ text: "" },
			],
			expect: {
				state: "done",
				steps: 3,
				tools: ["bash", "reply"],
				toolResults: [{ tool: "bash", includes: "buy milk" }],
				replies: ["Buy milk"],
			},
		},
	],
};
