import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, loadTool, replyAndEnd } from "./utils/script/index.ts";

export const monitorEvent: EvalCase = {
	name: "a monitor event arrives as a notice",
	dev: juniper(),
	turns: [
		{
			says: "Tell me when the deploy is done.",
			model: [
				loadTool("monitor watch a command"),
				call("monitor", {
					description: "the deploy",
					command: "echo deployed v42",
					timeout_ms: 2_000,
				}),
				...replyAndEnd("Watching the deploy. — Juniper"),
			],
			expect: {
				state: "done",
				toolResults: [
					{
						tool: "monitor",
						includes: "Monitor started with ID",
						isError: false,
					},
				],
				jobs: ["the deploy"],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("v42 is deployed. — Juniper"),
			expect: {
				state: "done",
				input: [
					"<task-type>monitor</task-type>",
					"<status>event</status>",
					'Monitor "the deploy" saw 1 new line',
					"<result>deployed v42</result>",
				],
			},
		},
		{
			says: "",
			notice: true,
			model: [{ text: "" }],
			expect: { state: "done", input: ['<summary>Monitor "the deploy" ended'] },
		},
	],
};
