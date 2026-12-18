import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, loadTool, replyAndEnd } from "./utils/script/index.ts";

export const agentStop: EvalCase = {
	name: "task_stop stops a helper with no notice and a later message resumes it",
	dev: juniper(),
	turns: [
		{
			says: "Look for a venue.",
			model: [
				call("agent", {
					description: "a venue",
					prompt: "Find a venue for 20 people.",
					name: "scout",
				}),
				...replyAndEnd("Looking. — Juniper"),
			],
			helpers: [call("ls", {})],
			helperSteps: 1,
			helperStepBudgetMs: 1,
			expect: { state: "done" },
		},
		{
			says: "Stop that for now.",
			model: [
				loadTool("stop background work task"),
				call("task_stop", { task_id: "scout" }),
				...replyAndEnd("Stopped it. — Juniper"),
			],
			helpers: [],
			expect: {
				state: "done",
				toolResults: [
					{ tool: "task_stop", includes: "Stopped scout.", isError: false },
				],
			},
		},
		{
			says: "Carry on with the venue, 30 people now.",
			model: [
				call("send_message", { to: "scout", message: "30 people now" }),
				...replyAndEnd("Back on it. — Juniper"),
			],
			helpers: [{ text: "The Old Mill seats 30.", sees: ["30 people now"] }],
			expect: {
				state: "done",
				toolResults: [
					{
						tool: "send_message",
						includes: "picked it up and is working in the background",
						isError: false,
					},
				],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("The Old Mill fits 30. — Juniper"),
			expect: {
				state: "done",
				input: ["<status>completed</status>", "The Old Mill seats 30."],
			},
		},
	],
};
