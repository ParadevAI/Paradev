import { z } from "zod";
import { defineOperation } from "../../operation";

export const automationsLogs = defineOperation({
	name: "automations_logs",
	cli: ["automations", "logs"],
	title: "List automation runs",
	description:
		"List recent runs for an automation. Returns up to `limit` runs ordered newest-first. Caller must be the automation's owner.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({
		automationId: z.string().uuid().describe("Automation UUID."),
		limit: z
			.number()
			.int()
			.min(1)
			.max(100)
			.default(20)
			.describe("Max runs to return. Default 20, max 100."),
	}),
	run: (input, ctx) => ctx.api.automation.listRuns.query(input),
});
