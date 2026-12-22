import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";

const NOTE = "Alice wants the launch on Friday; nothing else is open.";

export const rollover: EvalCase = {
	name: "a rollover that leaves a handover note",
	dev: juniper(),
	rollover: { tokens: 1, windowShare: 1, compactions: 100 },
	turns: [
		{
			says: "The launch is on Friday.",
			model: [
				{
					calls: [
						{ tool: "reply", args: { text: "Noted: Friday. — Juniper" } },
					],
				},
				{ text: "" },
			],
			handover: NOTE,
			expect: {
				state: "done",
				rollover: "context",
				handover: [NOTE],
			},
		},
		{
			says: "When is the launch?",
			model: [
				{ calls: [{ tool: "reply", args: { text: "On Friday. — Juniper" } }] },
				{ text: "" },
			],
			handover: NOTE,
			expect: {
				state: "done",
				input: ["Its handover note:", NOTE],
				replies: ["On Friday"],
			},
		},
	],
};
