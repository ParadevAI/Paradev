import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsPause = defineOperation({
	name: "automations_pause",
	cli: ["automations", "pause"],
	title: "Pause automation",
	description:
		"Pause an automation. Its schedules and event triggers stop firing until resumed. Caller must be the owner.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
		idempotentHint: true,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) =>
		ctx.api.automation.setEnabled.mutate({ id: input.id, enabled: false }),
	summary: (_output, input) => `Paused automation ${input.id}`,
});
