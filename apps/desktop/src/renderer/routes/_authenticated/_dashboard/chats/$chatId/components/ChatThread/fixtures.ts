import type { Message } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import {
	apiDev,
	apiMessage,
	bootstrap,
} from "@superset/chats-sync/test-fixtures";
import { NOW } from "../EventListPopover/fixtures";

export { NOW };

type ApiMessage = Parameters<typeof apiMessage>[0];

const LISTENS_TO_SUPPORT = {
	automationId: "auto-support",
	name: "Watch #support",
	action: "created",
	triggers: [
		{
			kind: "slack",
			config: {
				event: "message_in_channel",
				channels: { mode: "list", ids: ["C0123"] },
			},
		},
	],
	labels: { C0123: "#support" },
} satisfies Message["automationChange"];

/** A person asks a Dev to watch a channel; the Dev sets it up, gets two events and says what needs a person. */
const thread = (groupId: string, devId: string): ApiMessage[] => {
	const dev = { groupId, authorId: null, authorDevId: devId };
	const event = (title: string, at: string) => ({
		automationId: "auto-support",
		automationName: "Watch #support",
		source: "slack",
		title,
		url: null,
		at,
	});
	return [
		{
			id: `${groupId}-ask`,
			groupId,
			authorId: "u1",
			text: "Watch #support and tell me when something is urgent.",
			at: "2026-10-10T09:00:00.000Z",
		},
		{
			...dev,
			id: `${groupId}-yes`,
			turnId: `${groupId}-turn`,
			text: "Done. I read each new message in #support and write here when something is urgent.",
			at: "2026-10-10T09:01:00.000Z",
		},
		{
			...dev,
			id: `${groupId}-trigger`,
			turnId: `${groupId}-turn`,
			text: "Added the trigger “Watch #support”",
			automationChange: LISTENS_TO_SUPPORT,
			at: "2026-10-10T09:01:30.000Z",
		},
		{
			...dev,
			id: `${groupId}-event-1`,
			text: "How do I change the email of my account?",
			event: event(
				"How do I change the email of my account?",
				"2026-10-10T09:10:00.000Z",
			),
			eventStatus: "did",
			eventNote: "Answered in the thread with the steps.",
			at: "2026-10-10T09:10:00.000Z",
		},
		{
			...dev,
			id: `${groupId}-event-2`,
			text: "Checkout fails for EU cards",
			event: event("Checkout fails for EU cards", "2026-10-10T09:12:00.000Z"),
			eventStatus: "told",
			at: "2026-10-10T09:12:00.000Z",
		},
		{
			...dev,
			id: `${groupId}-told`,
			text: "Checkout fails for EU cards: 14 orders lost since 9:12. Should I file it as urgent?",
			at: "2026-10-10T09:13:00.000Z",
		},
	];
};

export const STATE = fromBootstrap(
	bootstrap({
		devs: [
			apiDev({}),
			apiDev({
				id: "m-trip",
				kind: "group",
				name: "Trip",
				ownerUserId: null,
				groupId: "g-trip",
			}),
		],
		messages: [...thread("g-me", "m-me"), ...thread("g-trip", "m-trip")].map(
			(message) => apiMessage(message),
		),
	}),
);
