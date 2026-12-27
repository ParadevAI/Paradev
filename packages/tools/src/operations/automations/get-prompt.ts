import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsGetPrompt = defineOperation({
	name: "automations_get_prompt",
	cli: ["automations", "prompt", "get"],
	title: "Get automation prompt",
	description:
		"Fetch the full prompt body (markdown) for one automation. Use this when you need to read or edit the prompt — automations_get and automations_list omit the body to keep responses small. Caller must be the automation's owner.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) => ctx.api.automation.getPrompt.query({ id: input.id }),
});
