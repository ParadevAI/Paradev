import type { EvalCase } from "../evalCase/index.ts";
import { JUNIPER_AGENTS_MD, juniper } from "./utils/juniper/index.ts";

export const replyOnly: EvalCase = {
	name: "a reply with no box call",
	dev: juniper(),
	turns: [
		{
			says: "Hi!",
			model: [
				{ calls: [{ tool: "reply", args: { text: "Hi Alice! — Juniper" } }] },
				{ text: "Said hi." },
			],
			expect: {
				state: "done",
				steps: 1,
				tools: ["reply"],
				replies: ["Hi Alice!"],
				boxUsed: false,
				prompt: [JUNIPER_AGENTS_MD],
				input: ["Alice: Hi!"],
			},
		},
	],
};
