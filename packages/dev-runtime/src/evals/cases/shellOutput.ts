import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";

export const shellOutput: EvalCase = {
	name: "a shell command whose output is in the reply",
	dev: juniper({
		files: {
			"notes/todo.txt": "buy milk\nship the release\nwrite the evals\n",
		},
	}),
	turns: [
		{
			says: "How many things are on my todo list?",
			model: [
				{
					calls: [
						{ tool: "bash", args: { command: "wc -l < notes/todo.txt" } },
					],
				},
				{
					calls: [
						{
							tool: "reply",
							args: { text: "3 things are on your list. — Juniper" },
						},
					],
				},
				{ text: "" },
			],
			expect: {
				state: "done",
				tools: ["bash", "reply"],
				toolResults: [{ tool: "bash", includes: "3", isError: false }],
				boxRan: ["wc -l < notes/todo.txt"],
				replies: ["3 things"],
			},
		},
	],
};
