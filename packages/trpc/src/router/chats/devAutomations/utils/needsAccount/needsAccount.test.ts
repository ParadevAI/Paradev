import { expect, test } from "bun:test";
import { draftTriggerSchema } from "@superset/shared/automation-triggers";
import { needsAccount } from "./needsAccount";

const config = (value: Record<string, unknown>) =>
	draftTriggerSchema.parse({ config: value }).config;

test("a group's Dev cannot use triggers that match on an owner's account", () => {
	const any = { mode: "any" };
	expect(
		needsAccount([config({ kind: "linear", event: "issue.created" })]),
	).toContain("linear");
	expect(
		needsAccount([
			config({
				kind: "slack",
				event: "message_in_channel",
				channels: { mode: "list", ids: ["C1"] },
				actor: { mode: "me" },
			}),
		]),
	).toContain('"me"');
	expect(
		needsAccount(
			[config({ kind: "gmail", event: "message.received", from: any })],
			new Set(["gmail"]),
		),
	).toBeNull();
	expect(
		needsAccount([
			config({ kind: "sentry", event: "issue.created", projects: any }),
			config({ kind: "webhook" }),
		]),
	).toBeNull();
});
