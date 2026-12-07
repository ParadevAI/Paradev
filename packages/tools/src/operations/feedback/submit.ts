import { z } from "zod";
import { ToolError } from "../../errors";
import { defineOperation } from "../../operation";

/**
 * Vercel rejects request bodies above 4.5 MB before the route's own limit
 * runs. The request limit leaves room for the report, the title and the JSON
 * framing; the CLI keeps a further 100 KB of a user's files free for its
 * diagnostics bundle.
 */
const VERCEL_MAX_REQUEST_BODY_BYTES = 4_500_000;
export const MAX_REQUEST_ATTACHMENT_BASE64_CHARS =
	VERCEL_MAX_REQUEST_BODY_BYTES - 100_000;
export const MAX_ATTACHMENT_TOTAL_BASE64_CHARS =
	MAX_REQUEST_ATTACHMENT_BASE64_CHARS - 100_000;
export const MAX_ATTACHMENTS = 5;

export const feedbackSubmit = defineOperation({
	name: "feedback_submit",
	cli: ["feedback", "submit"],
	title: "Submit feedback",
	description:
		"Send a bug report, feature request or general feedback privately to the Paradev team. It is sent from the calling user's account, and a copy goes to their email so the team can reply. Use it only when the user asks to report something about Paradev itself; confirm the title and report with them first.",
	annotations: {
		readOnlyHint: false,
		destructiveHint: false,
		openWorldHint: true,
	},
	input: z.object({
		type: z.enum(["bug", "feature", "general"]).describe("Kind of feedback."),
		title: z.string().min(1).max(200).describe("One-line summary."),
		body: z
			.string()
			.min(1)
			.max(20_000)
			.describe(
				"Full report: what happened, what was expected, steps to reproduce.",
			),
		appVersion: z
			.string()
			.max(100)
			.optional()
			.describe("Paradev version the report is about, when known."),
		os: z
			.string()
			.max(200)
			.optional()
			.describe("Operating system the report is about, when known."),
		attachments: z
			.array(
				z.object({
					filename: z.string().min(1).max(200),
					contentBase64: z.string().min(1),
				}),
			)
			.optional()
			.describe(
				`Files to attach (screenshots, logs), base64-encoded. At most ${MAX_ATTACHMENTS}, ${MAX_REQUEST_ATTACHMENT_BASE64_CHARS} base64 characters in total.`,
			),
	}),
	async run(input, ctx) {
		const attachments = input.attachments ?? [];
		if (attachments.length > MAX_ATTACHMENTS) {
			throw new ToolError(
				`At most ${MAX_ATTACHMENTS} attachments per submission`,
			);
		}
		const totalChars = attachments.reduce(
			(sum, attachment) => sum + attachment.contentBase64.length,
			0,
		);
		if (totalChars > MAX_REQUEST_ATTACHMENT_BASE64_CHARS) {
			throw new ToolError(
				`Attachments exceed the ${MAX_REQUEST_ATTACHMENT_BASE64_CHARS} base64 character total limit`,
				"Attach fewer or smaller files",
			);
		}
		await ctx.api.support.submitFeedback.mutate({
			...input,
			attachments: attachments.length > 0 ? attachments : undefined,
		});
		return { submitted: true, attachments: attachments.length };
	},
	summary() {
		return "Feedback sent to the Paradev team. A copy was CC'd to your account email; reply there with any follow-up so it stays on the same thread.";
	},
});
