import { expect, test } from "bun:test";
import type { TriggerConfigValue } from "@superset/dev-runtime/triggers";
import type { TriggerOption } from "../../../../integration/trigger-options";
import { TRIGGER_APPS } from "../triggerCatalogue";
import { triggerConfig } from "./triggerConfig";

const LISTS: Record<string, TriggerOption[]> = {
	channels: [
		{ id: "C1", label: "#support" },
		{ id: "C2", label: "#support-eu" },
	],
	people: [{ id: "U1", label: "Sam Lee" }],
	repositories: [
		{ id: "1", label: "app", hint: "acme" },
		{ id: "2", label: "app", hint: "other" },
	],
	statuses: [
		{ id: "s1", label: "Backlog · ENG" },
		{ id: "s2", label: "Done, really · ENG" },
	],
};

const made = (
	app: "slack" | "github" | "linear" | "schedule",
	event: string,
	given: Record<string, TriggerConfigValue>,
	lists = LISTS,
) =>
	triggerConfig(
		{ app, spec: TRIGGER_APPS[app], event },
		given,
		async (key) => lists[key] ?? [],
	);
const refused = (...args: Parameters<typeof made>) =>
	made(...args).then(
		() => "accepted",
		(error: Error) => error.message,
	);

test("names become ids, with or without their mark, and keep their labels", async () => {
	expect(
		await made("slack", "message_in_channel", {
			channels: "#support, support-EU",
			actor: "@Sam Lee",
			includeThreadReplies: "true",
			messageFilter: "a, b",
		}),
	).toEqual({
		config: {
			channels: ["C1", "C2"],
			actor: ["U1"],
			includeThreadReplies: true,
			messageFilter: "a, b",
		},
		labels: { C1: "#support", C2: "#support-eu", U1: "Sam Lee" },
	});
	expect(
		(await made("github", "pull_request.opened", { repositories: "acme/app" }))
			.config,
	).toEqual({ repositories: ["1"] });
});

test("a name with a comma in it, and a state without its team, are found", async () => {
	const status = async (toStatus: string) =>
		(await made("linear", "issue.status_changed", { toStatus })).config;
	expect(await status("Done, really")).toEqual({ toStatus: ["s2"] });
	expect(await status("backlog")).toEqual({ toStatus: ["s1"] });
});

test("a name that is not there, or is there twice, is refused with what is", async () => {
	expect(
		await refused("slack", "message_in_channel", { channels: "#suppor" }),
	).toBe('channels: Slack has no "#suppor". Close: #support, #support-eu');
	expect(
		await refused("github", "pull_request.opened", { repositories: "app" }),
	).toBe(
		'repositories: "app" is more than one: acme/app (1), other/app (2). Give the id',
	);
});

test("a missing or unknown field is refused with what the event takes", async () => {
	expect(await refused("slack", "message_in_channel", {})).toBe(
		"message_in_channel is missing channels: give each as config. It needs channels; it can take actor, messageFilter, includeThreadReplies, completionReaction",
	);
	expect(await refused("schedule", "", { rrule: "FREQ=DAILY" })).toContain(
		"A schedule is missing timezone",
	);
	expect(await refused("linear", "cycle.ended", { labels: "Bug" })).toContain(
		'no config "labels". It can take teams',
	);
});

test("when the app's list cannot be read, only an id is taken", async () => {
	expect(
		(await made("slack", "message_in_channel", { channels: "C9" }, {})).config,
	).toEqual({ channels: ["C9"] });
	expect(
		await refused("slack", "message_in_channel", { channels: "#support" }, {}),
	).toContain("give its id");
});
