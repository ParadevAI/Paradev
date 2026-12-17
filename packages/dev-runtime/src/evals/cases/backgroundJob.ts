import type { EvalCase } from "../evalCase/index.ts";
import { juniper } from "./juniper.ts";

export const backgroundJob: EvalCase = {
	name: "a background command that becomes a job",
	dev: juniper(),
	turns: [
		{
			says: "Start the nightly export.",
			model: [
				{
					calls: [
						{
							tool: "bash_background",
							args: {
								command: "sleep 30",
								description: "Run the nightly export",
							},
						},
					],
				},
				{
					calls: [
						{
							tool: "reply",
							args: { text: "The export is running. — Juniper" },
						},
					],
				},
				{ text: "" },
			],
			expect: {
				state: "done",
				tools: ["bash_background", "reply"],
				toolResults: [
					{
						tool: "bash_background",
						includes: "Started background shell",
						isError: false,
					},
				],
				jobs: ["sleep 30"],
				boxRan: ["sleep 30"],
				replies: ["The export is running"],
			},
		},
	],
};
