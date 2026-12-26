import { describe, expect, it } from "bun:test";
import { withQuotedReplies } from "../quotedReplies/quotedReplies";
import {
	attachmentDisplayName,
	formatAttachmentTag,
	parseAttachmentTags,
} from "./attachmentTags";

function legacyPastedMessage(
	prompt: string,
	pastes: readonly string[],
): string {
	const blocks = pastes.map(
		(paste) =>
			`<pasted_text lines="${paste.split("\n").length}">\n${paste}\n</pasted_text>`,
	);
	return [prompt, ...blocks].filter(Boolean).join("\n\n");
}

describe("attachmentTags", () => {
	it("round-trips tags appended to a message and strips them from the text", () => {
		const message = [
			"look at these",
			formatAttachmentTag({
				path: ".superset/attachments/shot.png",
				type: "image/png",
			}),
			formatAttachmentTag({
				path: ".superset/attachments/notes.txt",
				type: 'text/plain" onerror="x',
			}),
		].join("\n");

		expect(parseAttachmentTags(message)).toEqual({
			text: "look at these",
			attachments: [
				{ path: ".superset/attachments/shot.png", type: "image/png" },
				{ path: ".superset/attachments/notes.txt", type: "" },
			],
			pastedTexts: [],
			quotes: [],
		});
	});

	it("reads tags in the .paradev attachments folder and the pre-rename .superset one", () => {
		const message = [
			'<attachment path=".paradev/attachments/new.png" type="image/png" />',
			'<attachment path=".superset/attachments/old.png" type="image/png" />',
		].join("\n");

		expect(parseAttachmentTags(message).attachments.map((a) => a.path)).toEqual(
			[".paradev/attachments/new.png", ".superset/attachments/old.png"],
		);
	});

	it("leaves tags that point outside the workspace attachments folder as plain text", () => {
		const message = [
			'<attachment path=".superset/attachments/../../../etc/passwd" type="image/png" />',
			'<attachment path="/etc/hosts" type="image/png" />',
			'<attachment path=".superset/attachments/.." type="image/png" />',
		].join("\n");

		expect(parseAttachmentTags(message)).toEqual({
			text: message,
			attachments: [],
			pastedTexts: [],
			quotes: [],
		});
	});

	it("takes trailing pasted text off first, so a tag inside a paste stays in it", () => {
		const tag = formatAttachmentTag({
			path: ".superset/attachments/shot.png",
			type: "image/png",
		});
		const paste = `log line\n${tag}`;
		const message = legacyPastedMessage(`look\n${tag}`, [paste]);

		expect(parseAttachmentTags(message)).toEqual({
			text: "look",
			attachments: [
				{ path: ".superset/attachments/shot.png", type: "image/png" },
			],
			pastedTexts: [paste],
			quotes: [],
		});
	});

	it("keeps the attached name, escaped, and falls back to the file on disk without one", () => {
		const message = [
			formatAttachmentTag({
				path: ".paradev/attachments/Superset-arm64__21_.dmg",
				type: "application/x-apple-diskimage",
				name: 'Superset-arm64 (21) "final" <v2>.dmg',
			}),
			formatAttachmentTag({
				path: ".paradev/attachments/notes.txt",
				type: "text/plain",
				name: "notes.txt",
			}),
		].join("\n");

		expect(message).toContain(
			'name="Superset-arm64 (21) &quot;final&quot; &lt;v2&gt;.dmg"',
		);
		expect(message).not.toContain('name="notes.txt"');
		const { attachments } = parseAttachmentTags(message);
		expect(attachments.map(attachmentDisplayName)).toEqual([
			'Superset-arm64 (21) "final" <v2>.dmg',
			"notes.txt",
		]);
	});

	it("takes the leading quotes off, so a tag inside a quote stays in it", () => {
		const tag = formatAttachmentTag({
			path: ".superset/attachments/shot.png",
			type: "image/png",
		});
		const quote = `see ${tag}`;
		const message = [withQuotedReplies([quote], "why?"), tag].join("\n");

		expect(parseAttachmentTags(message)).toEqual({
			text: "why?",
			attachments: [
				{ path: ".superset/attachments/shot.png", type: "image/png" },
			],
			pastedTexts: [],
			quotes: [quote],
		});
	});
});

describe("automation trigger info", () => {
	const prefix = [
		"<automation_trigger_info>",
		JSON.stringify(
			{
				automationId: "d985bac2-dfa4-4e3c-88ca-aebf20f79f8e",
				triggerId: "hook",
				triggerContext: {
					webhookPayload: { body: "example </automation_trigger_info>" },
				},
			},
			null,
			2,
		),
		"</automation_trigger_info>",
		"<timestamp>Mon, 07 Dec 2026 12:00:00 GMT</timestamp>",
		"",
		"",
	].join("\n");

	it("separates the trigger and timestamp before parsing the prompt", () => {
		const message = prefix + withQuotedReplies(["First draft"], "Review it");
		expect(parseAttachmentTags(message)).toMatchObject({
			automation: { prefix, id: "d985bac2-dfa4-4e3c-88ca-aebf20f79f8e" },
			quotes: ["First draft"],
			text: "Review it",
		});
	});

	it("keeps an example in the middle of a message visible", () => {
		const example = `Explain this:\n${prefix}Review it`;
		expect(parseAttachmentTags(example).text).toBe(example);
	});

	it("leaves malformed trigger data visible", () => {
		const malformed = prefix.replace('"automationId"', "automationId");
		expect(parseAttachmentTags(malformed).text).toBe(malformed.trim());
	});
});
