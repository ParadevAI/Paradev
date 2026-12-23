import { expect, test } from "bun:test";
import { threadFromLink } from "./thread-link.ts";

const CHAT = "0b0f7a1e-1111-4222-8333-444455556666";
const THREAD = "9c9f7a1e-1111-4222-8333-444455556666";
const target = { chatId: CHAT, threadId: THREAD };

test.each([
	`https://app.paradev.com/chats/${CHAT}?thread=${THREAD}`,
	`https://app.paradev.com/chats/${CHAT}?from=dev&thread=${THREAD}#end`,
	`https://app.paradev.com/chats/${CHAT}/threads/${THREAD}`,
	`paradev://chats/${CHAT}?thread=${THREAD}`,
	`superset://chats/${CHAT}/threads/${THREAD}`,
])("%s is a link to a thread", (href) => {
	expect(threadFromLink(href)).toEqual(target);
});

test.each([
	undefined,
	`https://app.paradev.com/chats/${CHAT}`,
	`https://app.paradev.com/page/a?next=/chats/${CHAT}?thread=${THREAD}`,
	`javascript://chats/${CHAT}?thread=${THREAD}`,
])("%s is not", (href) => {
	expect(threadFromLink(href)).toBeNull();
});
