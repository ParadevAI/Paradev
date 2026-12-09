import { z } from "zod";
import { defineOperation } from "../../operation";
import { automationIdInput } from "./shared-inputs";

export const automationsGet = defineOperation({
	name: "automations_get",
	cli: ["automations", "get"],
	title: "Get automation",
	description:
		"Get a single automation's metadata. Returns name, schedule, agent, host — the prompt body is omitted (call automations_get_prompt to fetch it). For run history, call automations_logs. Caller must be the automation's owner.",
	annotations: {
		readOnlyHint: true,
		destructiveHint: false,
		openWorldHint: false,
	},
	input: z.object({ id: automationIdInput }),
	run: (input, ctx) => ctx.api.automation.get.query({ id: input.id }),
});
