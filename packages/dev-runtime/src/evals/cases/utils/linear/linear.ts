import type { EvalApp } from "../../../evalCase/index.ts";

export const linear = (connected: boolean): EvalApp => ({
	name: "linear",
	displayName: "Linear",
	description: "the owner's Linear issues",
	connected,
	tools: [
		{
			name: "list_issues",
			description: "List the owner's open Linear issues",
			result: "ENG-1 Fix the login page\nENG-2 Ship the evals",
		},
	],
});
