import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, replyAndEnd } from "./utils/script/index.ts";

export const bashTimeout: EvalCase = {
	name: "a command that outlasts its timeout moves to the background",
	dev: juniper(),
	turns: [
		{
			says: "Run the slow build.",
			model: [
				call("bash", {
					command: "echo started; sleep 0.3; echo done",
					timeout: 100,
					description: "the slow build",
				}),
				...replyAndEnd("The build is still going. — Juniper"),
			],
			expect: {
				state: "done",
				toolResults: [
					{
						tool: "bash",
						includes: "so it moved to the background with ID",
						isError: false,
					},
				],
				jobs: ["the slow build"],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("The build finished. — Juniper"),
			expect: {
				state: "done",
				input: [
					'<summary>Command "the slow build" exited with code 0</summary>',
					"<result>started\ndone</result>",
				],
			},
		},
	],
};
