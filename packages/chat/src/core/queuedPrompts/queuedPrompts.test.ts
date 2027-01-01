import { expect, test } from "bun:test";
import { promptNotQueuedMessage } from "../../protocol/errors";
import type { UserContent, UserMessage } from "../../protocol/items";
import {
	formatAttachmentTag,
	parseAttachmentTags,
} from "../attachmentTags/attachmentTags";
import { formatPastedText } from "../pastedText/pastedText";
import { withQuotedReplies } from "../quotedReplies/quotedReplies";
import { userMessageText } from "../transcript/transcript";
import { editedPromptContent, removeQueuedPrompts } from "./queuedPrompts";

test("an edit changes only the text and keeps the trigger, quotes, pastes and files", () => {
	const image: UserContent = {
		type: "attachment",
		attachmentId: "attachment-1",
		name: "home.png",
		mimeType: "image/png",
	};
	const tag = {
		path: ".superset/attachments/log-0123456789ab.txt",
		type: "text/plain",
	};
	const trigger =
		'<automation_trigger_info>\n{"automationId":"daily","triggerContext":{}}\n</automation_trigger_info>\n\n';
	const original: UserContent[] = [
		{
			type: "text",
			text: `${trigger}${withQuotedReplies(["a quote"], "old text")}\n${formatAttachmentTag(tag)}\n${formatPastedText("one\ntwo")}`,
		},
		image,
	];
	const before = parseAttachmentTags(userMessageText({ content: original }));
	expect(before).toMatchObject({
		automation: { prefix: trigger },
		quotes: ["a quote"],
		attachments: [tag],
		pastedTexts: ["one\ntwo"],
	});

	const edited = editedPromptContent(original, "  new text\nsecond line ");

	expect(edited.slice(1)).toEqual([image]);
	expect(parseAttachmentTags(userMessageText({ content: edited }))).toEqual({
		...before,
		text: "new text\nsecond line",
	});
});

test("clearing the queue tries every prompt and reports only a real failure", async () => {
	const prompts = ["gone", "refused", "removed"].map(
		(id): UserMessage => ({
			id,
			kind: "user_message",
			startedAtMs: 1,
			queued: true,
			content: [{ type: "text", text: id }],
		}),
	);
	const failures: Record<string, string> = {
		gone: promptNotQueuedMessage("gone"),
	};
	const tried: string[] = [];
	const remove = async (itemId: string) => {
		tried.push(itemId);
		const failure = failures[itemId];
		if (failure) throw new Error(failure);
	};

	await removeQueuedPrompts(prompts, remove);
	expect(tried).toEqual(["gone", "refused", "removed"]);

	failures.refused = "host offline";
	await expect(removeQueuedPrompts(prompts, remove)).rejects.toThrow(
		"host offline",
	);
	expect(tried).toHaveLength(6);
});
