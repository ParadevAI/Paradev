import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsRun = defineOperation({
	name: "automations_run",
	cli: ["automations", "run"],
	title: "Run automation",
	description:
		"Dispatch an automation immediately, without waiting for a schedule or event. Returns the new run ID; does not wait for completion. Use automations_logs to track progress.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) => ctx.api.automation.runNow.mutate({ id: input.id }),
	summary: (output, input) =>
		`Dispatched automation ${input.id}. Run id: ${output.runId}`,
});
