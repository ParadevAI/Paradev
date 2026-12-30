import type { EventStatus, Message } from "@superset/chats-core";
import { fromBootstrap } from "@superset/chats-sync";
import { bootstrap } from "@superset/chats-sync/test-fixtures";

export const NOW = new Date("2026-10-10T12:00:00.000Z");

export const STATE = fromBootstrap(bootstrap());

const DEV = "m-trip";

/** An event that came to the trip's Dev, `minute` minutes past nine. */
export function eventMessage(
	id: string,
	minute: number,
	fields: {
		source?: string;
		automationName?: string;
		title: string;
		url?: string | null;
		status?: EventStatus;
		note?: string;
	},
): Message {
	const at = `2026-10-10T09:${String(minute).padStart(2, "0")}:00.000Z`;
	return {
		id,
		chatId: "g-trip",
		authorId: null,
		authorDevId: DEV,
		text: fields.title,
		at,
		automationRunId: `run-${id}`,
		event: {
			automationId: "auto-triage",
			automationName: fields.automationName ?? "Bug triage",
			source: fields.source ?? "linear",
			title: fields.title,
			url:
				fields.url === undefined
					? `https://linear.app/acme/issue/${id}`
					: fields.url,
			at,
		},
		...(fields.status ? { eventStatus: fields.status } : {}),
		...(fields.note ? { eventNote: fields.note } : {}),
	};
}

export const PR_OPENED = eventMessage("pr-482", 2, {
	source: "github",
	automationName: "PR review",
	title: "PR #482 opened: Fix the flaky deploy",
	url: "https://github.com/acme/app/pull/482",
});

/** A morning of triage: Linear and Sentry events, one of which needs a person. */
export const STRETCH = [
	eventMessage("ENG-311", 2, {
		title: "ENG-311: Dark mode toggle resets on reload",
		status: "did",
		note: "Labelled it as a bug and assigned it to the web team",
	}),
	eventMessage("sentry-1", 9, {
		source: "sentry",
		title: "TypeError: Cannot read properties of undefined (reading 'price')",
		url: "https://sentry.io/issues/1",
		status: "skipped",
		note: "Same error as yesterday's, already fixed in main",
	}),
	eventMessage("ENG-312", 14, {
		title: "ENG-312: Checkout fails for EU cards",
		status: "told",
		note: "Checkout is down for EU customers: someone needs to roll back",
	}),
	eventMessage("ENG-313", 21, {
		title: "ENG-313: Typo on the pricing page",
		status: "did",
		note: "Opened a pull request with the fix",
	}),
	eventMessage("sentry-2", 33, {
		source: "sentry",
		title: "Timeout in /api/search",
		url: "https://sentry.io/issues/2",
		status: "skipped",
		note: "A single slow request, not a trend",
	}),
	eventMessage("ENG-314", 47, {
		title: "ENG-314: Update the onboarding copy",
		status: "skipped",
		note: "Only a comment from the designer",
	}),
];
