import { z } from "zod";
import { defineOperation } from "../../operation";
import { formatAutomationDate } from "./format";
import { automationIdInput } from "./shared-inputs";

export const automationsResume = defineOperation({
	name: "automations_resume",
	cli: ["automations", "resume"],
	title: "Resume automation",
	description:
		"Resume a paused automation. Event triggers fire again, and the next scheduled fire is recomputed from the RRULE. Caller must be the owner.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
		idempotentHint: true,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) =>
		ctx.api.automation.setEnabled.mutate({ id: input.id, enabled: true }),
	summary: (output, input) =>
		`Resumed automation ${input.id}. Next run: ${formatAutomationDate(output.nextRunAt, output.timezone)}`,
});
