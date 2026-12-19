import { describe, expect, test } from "bun:test";
import type { ToolContext } from "../../context";
import { ToolError } from "../../errors";
import { feedbackSubmit, MAX_REQUEST_ATTACHMENT_BASE64_CHARS } from "./submit";

function context(onSubmit: (input: unknown) => void): ToolContext {
	return {
		organizationId: "org-1",
		api: {
			support: {
				submitFeedback: { mutate: async (input: unknown) => onSubmit(input) },
			},
		},
	} as unknown as ToolContext;
}

describe("feedback_submit", () => {
	test("sends the report and counts its attachments", async () => {
		let sent: unknown;
		const output = await feedbackSubmit.run(
			feedbackSubmit.input.parse({
				type: "bug",
				title: "Crash",
				body: "It crashed.",
				attachments: [{ filename: "a.log", contentBase64: "YQ==" }],
			}),
			context((input) => {
				sent = input;
			}),
		);
		expect(output).toEqual({ submitted: true, attachments: 1 });
		expect(sent).toMatchObject({
			type: "bug",
			attachments: [{ filename: "a.log", contentBase64: "YQ==" }],
		});
	});

	test("rejects attachments over the request body budget before sending", async () => {
		let called = false;
		const run = feedbackSubmit.run(
			feedbackSubmit.input.parse({
				type: "bug",
				title: "Big",
				body: "Too big.",
				attachments: [
					{
						filename: "big.log",
						contentBase64: "a".repeat(MAX_REQUEST_ATTACHMENT_BASE64_CHARS + 1),
					},
				],
			}),
			context(() => {
				called = true;
			}),
		);
		await expect(run).rejects.toBeInstanceOf(ToolError);
		expect(called).toBe(false);
	});
});
