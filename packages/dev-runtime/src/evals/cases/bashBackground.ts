import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./utils/juniper/index.ts";
import { call, replyAndEnd } from "./utils/script/index.ts";

export const bashBackground: EvalCase = {
	name: "bash with run_in_background ends with a notice naming its output file",
	dev: juniper(),
	turns: [
		{
			says: "Start the nightly export.",
			model: [
				call("bash", {
					command: "echo exported",
					run_in_background: true,
					description: "the nightly export",
				}),
				...replyAndEnd("The export is running. — Juniper"),
			],
			expect: {
				state: "done",
				toolResults: [
					{
						tool: "bash",
						includes: "Command running in the background with ID",
						isError: false,
					},
				],
				jobs: ["the nightly export"],
				boxRan: ["echo exported"],
			},
		},
		{
			says: "",
			notice: true,
			model: replyAndEnd("The export finished. — Juniper"),
			expect: {
				state: "done",
				input: [
					"<task-type>shell</task-type>",
					'<summary>Command "the nightly export" exited with code 0</summary>',
					"<output-file>",
					".log</output-file>",
					"<result>exported</result>",
				],
			},
		},
	],
};
