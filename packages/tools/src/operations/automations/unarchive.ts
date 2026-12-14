import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsUnarchive = defineOperation({
	name: "automations_unarchive",
	cli: ["automations", "unarchive"],
	title: "Unarchive automation",
	description:
		"Restore an archived automation. It comes back paused; call automations_resume to start it again.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
		idempotentHint: true,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) => ctx.api.automation.unarchive.mutate({ id: input.id }),
	summary: (_output, input) => `Restored automation ${input.id} (paused)`,
});
