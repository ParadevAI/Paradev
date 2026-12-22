import { expect, test } from "bun:test";
import { draftTriggerSchema } from "@superset/shared/automation-triggers";
import { triggerLabels } from "./triggerLabels";

const CONTEXT = { organizationId: "org", userId: "user" };
const inChannels = (...ids: string[]) =>
	draftTriggerSchema.parse({
		config: {
			kind: "slack",
			event: "message_in_channel",
			channels: { mode: "list", ids },
		},
	}).config;

test("names the ids a loaded list has and says which it does not have", async () => {
	let loads = 0;
	const channels = async () => {
		loads++;
		return [
			{ id: "C1", label: "#support" },
			{ id: "C2", label: "#other" },
		];
	};
	expect(
		await triggerLabels([inChannels("C1"), inChannels("C9")], CONTEXT, {
			slack: { channels },
		}),
	).toEqual({ labels: { C1: "#support" }, unknown: ["channels: C9"] });
	expect(loads).toBe(1);
});

test("a list that failed to load names nothing and calls nothing unknown", async () => {
	const channels = () => Promise.reject(new Error("missing_scope"));
	expect(
		await triggerLabels([inChannels("C1")], CONTEXT, { slack: { channels } }),
	).toEqual({ labels: {}, unknown: [] });
});
