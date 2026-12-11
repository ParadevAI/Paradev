import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsSetPrompt = defineOperation({
	name: "automations_set_prompt",
	cli: ["automations", "prompt", "set"],
	title: "Set automation prompt",
	description:
		"Replace the full prompt body (markdown) for one automation. The new prompt fully overwrites the old one — fetch with automations_get_prompt first if you only want to edit. Caller must be the automation's owner.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: true,
		openWorldHint: false,
		idempotentHint: true,
	},
	input: z.object({
		id: automationIdInput,
		prompt: z
			.string()
			.min(1)
			.max(100_000)
			.describe(
				"Full markdown prompt the automation runs. Replaces the existing prompt entirely.",
			),
	}),
	run: (input, ctx) => ctx.api.automation.setPrompt.mutate(input),
	summary: (output, input) =>
		`Updated prompt for "${output.name}" (${input.prompt.length} chars).`,
});
