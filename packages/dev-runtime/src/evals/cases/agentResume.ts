import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, replyAndEnd } from "./utils/script/index.ts";

export const agentResume: EvalCase = {
	name: "send_message to an ended helper resumes it with its history",
	dev: juniper(),
	turns: [
		{
			says: "Draft the trip note.",
			model: [
				call("agent", {
					description: "the trip note",
					prompt: "Draft a trip note for Goa.",
					subagent_type: "writer",
					name: "draft",
				}),
				...replyAndEnd("Drafting. — Juniper"),
			],
			helpers: [{ text: "Draft v1: three long days in Goa." }],
			expect: { state: "done", jobs: ["the trip note"] },
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("Here's the draft. — Juniper"),
			expect: { state: "done", input: ["Draft v1"] },
		},
		{
			says: "Make it shorter.",
			model: [
				call("send_message", { to: "draft", message: "Make it shorter" }),
				...replyAndEnd("Shortening it. — Juniper"),
			],
			helpers: [
				{
					text: "Draft v2: Goa, three days.",
					sees: [
						"Task: Draft a trip note for Goa.",
						"Draft v1",
						"Make it shorter",
					],
				},
			],
			expect: {
				state: "done",
				toolResults: [
					{
						tool: "send_message",
						includes: "picked it up and is working in the background",
						isError: false,
					},
				],
				helperSaw: ["Make it shorter"],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("Shorter now. — Juniper"),
			expect: { state: "done", input: ["Draft v2: Goa, three days."] },
		},
	],
};
