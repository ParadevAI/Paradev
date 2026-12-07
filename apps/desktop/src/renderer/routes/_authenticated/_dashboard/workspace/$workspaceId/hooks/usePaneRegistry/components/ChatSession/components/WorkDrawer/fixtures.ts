import type { UserMessage } from "@superset/chat/protocol";
import { fn } from "storybook/test";
import type { DrawerQueue } from "./types";

export const LONG_PROMPT =
	"After the tests pass, update the changelog for every package that changed, write the release notes, and open a pull request that lists each change with a short reason";
export const UNBROKEN_PROMPT =
	"packages/chat-ui/src/components/PromptInput/components/AttachmentChip/AttachmentChip.stories.tsx";

export const withPaste = (text: string, paste: string) =>
	`${text}\n<pasted_text lines="${paste.split("\n").length}">\n${paste}\n</pasted_text>`;

export const prompt = (id: string, text: string): UserMessage => ({
	id,
	kind: "user_message",
	startedAtMs: 1_765_000_000_000,
	queued: true,
	content: [{ type: "text", text }],
});

export const PROMPTS = [
	prompt("q1", "Also add a test for the empty state"),
	prompt("q2", "Then run the linter"),
	prompt("q3", "Explain what you changed"),
];

export const queueOf = (
	prompts: UserMessage[],
	overrides: Partial<DrawerQueue> = {},
): DrawerQueue => ({
	prompts,
	paused: false,
	actionable: true,
	remove: fn(async () => {}),
	resume: fn(async () => {}),
	steer: fn(async () => {}),
	update: fn(async () => {}),
	...overrides,
});
