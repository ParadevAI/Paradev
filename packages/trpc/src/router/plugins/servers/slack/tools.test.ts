import { expect, test } from "bun:test";
import { missingScopes } from "../../proxy/missing-permission";
import { describeMessage, slackFailure } from "./tools";

test("a card posted by an app lists with its title and link", () => {
	expect(
		describeMessage({
			ts: "1.2",
			bot_id: "B1",
			text: "",
			attachments: [
				{
					title: "#8195 docs(agents): assign new PRs",
					title_link: "https://github.com/superset-sh/superset/pull/8195",
				},
			],
		}),
	).toBe(
		"[1.2] B1: #8195 docs(agents): assign new PRs https://github.com/superset-sh/superset/pull/8195",
	);
});

test("a missing scope is named in words the proxy reads", () => {
	const text = slackFailure({
		ok: false,
		error: "missing_scope",
		needed: "chat:write,chat:write.public",
		provided: "channels:read",
	});
	expect(
		missingScopes({ isError: true, content: [{ type: "text", text }] }),
	).toEqual(["chat:write", "chat:write.public"]);
	expect(slackFailure({ ok: false, error: "channel_not_found" })).toBe(
		"Slack API error: channel_not_found",
	);
});
