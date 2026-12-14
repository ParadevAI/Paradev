import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsDelete = defineOperation({
	name: "automations_delete",
	cli: ["automations", "delete"],
	title: "Delete automation",
	description:
		"Permanently delete an archived automation and its run history. This can't be undone. Archive it first with automations_archive. Caller must be the owner or an organization owner.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) =>
		ctx.api.automation.deleteArchived.mutate({ id: input.id }),
	summary: (_output, input) => `Deleted automation ${input.id}`,
});
