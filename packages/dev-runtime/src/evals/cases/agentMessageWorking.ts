import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, replyAndEnd } from "./utils/script/index.ts";

export const agentMessageWorking: EvalCase = {
	name: "send_message to a working helper is read before its next step",
	dev: juniper(),
	turns: [
		{
			says: "Find hotels in Goa.",
			model: [
				call("agent", {
					description: "hotels in Goa",
					prompt: "Find hotels in Goa.",
					name: "hotels",
				}),
				...replyAndEnd("On it. — Juniper"),
			],
			helpers: [call("ls", {})],
			helperSteps: 1,
			helperStepBudgetMs: 1,
			expect: { state: "done", helperSaw: ["Task: Find hotels in Goa."] },
		},
		{
			says: "Only ones by the beach.",
			model: [
				call("send_message", { to: "hotels", message: "Only by the beach" }),
				...replyAndEnd("Told it. — Juniper"),
			],
			helpers: [
				{ text: "Beach hotels: Sea View.", sees: ["Only by the beach"] },
			],
			expect: {
				state: "done",
				toolResults: [
					{
						tool: "send_message",
						includes: "Message queued for hotels (",
						isError: false,
					},
				],
				helperSaw: ["Only by the beach"],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("Sea View is by the beach. — Juniper"),
			expect: { state: "done", input: ["Beach hotels: Sea View."] },
		},
	],
};
