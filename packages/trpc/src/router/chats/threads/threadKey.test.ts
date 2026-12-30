import { expect, test } from "bun:test";
import { threadKey } from "./threadKey";

const keyOf = (
	provider: string,
	eventType: string,
	resourceKey: string | null,
) => threadKey({ provider, eventType, resourceKey });

test("a key that names one thing is the thread's key", () => {
	for (const [provider, eventType, key] of [
		["github", "issue_comment.created", "github:42#7"],
		["github", "push", "github:42@refs/heads/main"],
		["linear", "Issue.update", "linear:issue:9f"],
		["sentry", "issue.created", "sentry:3#11"],
		["gmail", "message.received", "gmail:c1:t1"],
		["slack", "message", "slack:C1:1700000000.1"],
		["notion", "comment.created", "notion:p1"],
		[
			"microsoft_teams",
			"message_in_channel",
			"microsoft_teams:t:19:a@thread.tacv2:17",
		],
	] as const)
		expect(keyOf(provider, eventType, key)).toBe(key);
});

test("a key that names a whole repository, channel or data source, or none, is no key", () => {
	expect(keyOf("github", "workflow_run.completed", "github:42")).toBeNull();
	expect(keyOf("slack", "channel_created", "slack:C1")).toBeNull();
	expect(
		keyOf(
			"microsoft_teams",
			"channel_created",
			"microsoft_teams:t:19:a@thread.tacv2",
		),
	).toBeNull();
	expect(
		keyOf("notion", "data_source.content_updated", "notion:d1"),
	).toBeNull();
	expect(keyOf("webhook", "delivery", null)).toBeNull();
	expect(threadKey(null)).toBeNull();
});
