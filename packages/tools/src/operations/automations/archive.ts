import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsArchive = defineOperation({
	name: "automations_archive",
	cli: ["automations", "archive"],
	title: "Archive automation",
	description:
		"Archive an automation. Its schedules and event triggers stop immediately and it leaves automations_list; its runs remain. automations_unarchive restores it, paused. Caller must be the owner or an organization owner.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: false,
		idempotentHint: true,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) => ctx.api.automation.archive.mutate({ id: input.id }),
	summary: (_output, input) => `Archived automation ${input.id}`,
});
