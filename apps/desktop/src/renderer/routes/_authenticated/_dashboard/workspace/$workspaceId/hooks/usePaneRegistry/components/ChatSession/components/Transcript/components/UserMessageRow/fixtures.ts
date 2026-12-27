import { formatAttachmentTag, formatQuotedReplies } from "@superset/chat/core";
import type {
	AvailableCommand,
	UserContent,
	UserMessage,
} from "@superset/chat/protocol";
import { WORKSPACE_ATTACHMENTS_DIR } from "@superset/shared/workspace-attachments";
import { env } from "renderer/env.renderer";
import {
	STORY_TIME_MS,
	STORY_WORKSPACE_ID,
} from "../../utils/messageRowStories";

export function userMessage(
	text: string,
	extra: UserContent[] = [],
): UserMessage {
	return {
		id: "user-1",
		kind: "user_message",
		startedAtMs: STORY_TIME_MS,
		completedAtMs: STORY_TIME_MS,
		content: [{ type: "text", text }, ...extra],
	};
}

export const SHORT_TEXT = "Fix the postcode error on checkout";

export const LONG_TEXT =
	"When I correct the postcode in the checkout form, the red error under the field stays until I type another character. It should go away as soon as the value is valid. Please check the blur handler, the submit handler and the order summary, which all seem to keep their own copy of the address, and add a test that types a bad postcode, fixes it and expects no error.";

export const LONG_WORD =
	"Look at /Users/dev/workplace/monorepo/apps/desktop/src/renderer/routes/_authenticated/_dashboard/workspace/settings/agents/claude/AgentSettingsPageWithAVeryLongNameThatDoesNotBreak.tsx";

export const MARKDOWN_TEXT =
	"Plan:\n- read `AddressForm.tsx`\n- **remove** the second check\n- run the tests";

export const PR_URL = "https://github.com/acme/storefront/pull/1287";

export const WORKSPACE_URL = `${env.NEXT_PUBLIC_WEB_URL}/workspaces/${STORY_WORKSPACE_ID}`;

export const COMMANDS: ReadonlyMap<string, AvailableCommand> = new Map([
	["review", { name: "review", description: "Review the current diff" }],
]);

export const STACK_TRACE = `TypeError: Cannot read properties of undefined (reading 'postcode')
    at validateAddress (src/checkout/validateAddress.ts:18:27)
    at onSubmit (src/checkout/AddressForm.tsx:64:9)
    at HTMLFormElement.callCallback (react-dom.development.js:4164:14)`;

export function pasted(text: string): string {
	return `<pasted_text lines="${text.split("\n").length}">\n${text}\n</pasted_text>`;
}

export function quoted(text: string): string {
	return formatQuotedReplies([text]);
}

export function attachmentTag(name: string, type: string): string {
	return formatAttachmentTag({
		path: `${WORKSPACE_ATTACHMENTS_DIR}/${name}`,
		type,
	});
}

export function attachmentPart(
	name: string,
	mimeType: string,
	attachmentId = `att-${name}`,
): UserContent {
	return { type: "attachment", attachmentId, name, mimeType, sizeBytes: 2048 };
}
