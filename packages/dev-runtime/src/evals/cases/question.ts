import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";

export const question: EvalCase = {
	name: "a question that ends the turn",
	dev: juniper(),
	turns: [
		{
			says: "Book the design review.",
			model: [
				{
					calls: [
						{
							tool: "question",
							args: {
								questions: [
									{
										question: "Which day works for the review?",
										options: [{ label: "Friday" }, { label: "Monday" }],
									},
								],
							},
						},
					],
				},
			],
			expect: {
				state: "asked",
				tools: ["question"],
				notTools: ["reply"],
				questions: ["Which day works for the review?"],
			},
		},
		{
			says: "Friday",
			model: [
				{
					calls: [
						{ tool: "reply", args: { text: "Booked for Friday. — Juniper" } },
					],
				},
				{ text: "" },
			],
			expect: { state: "done", replies: ["Booked for Friday"] },
		},
	],
};
