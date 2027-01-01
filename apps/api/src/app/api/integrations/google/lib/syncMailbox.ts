import { db } from "@superset/db/client";
import { automationEvents, type SelectConnection } from "@superset/db/schema";
import type { GmailMatchableEvent } from "@superset/shared/automation-matching";
import {
	advanceGmailHistoryId,
	type GmailMessage,
	getMessage,
	getProfile,
	googleConfigOf,
	headerValue,
	isGoogleQuotaError,
	listAddedMessages,
	messageHasAttachment,
	parseAddresses,
	patchGmailState,
} from "@superset/trpc/integrations/google";
import { and, eq, inArray } from "drizzle-orm";
import {
	ingestAutomationEvent,
	type NormalizedDelivery,
} from "@/lib/automations/ingestAutomationEvent";
import { enqueueMailboxSync } from "./enqueueMailboxSync";
import { isMailboxInUse } from "./isMailboxInUse";

/** Labels that mean the message left this mailbox rather than arrived in it. */
const OUTGOING_LABELS = new Set(["SENT", "DRAFT"]);

/** Leaves room for one last Google call inside the routes' 60 s limit. */
export const SYNC_TIME_BUDGET_MS = 30_000;

/** Older mail is an import, not an arrival. */
const MAX_MESSAGE_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type MailboxSyncResult = {
	/** No history id to diff from yet, or the stored one was too old. */
	baseline: boolean;
	/** False when the run stopped early and queued another to continue. */
	complete: boolean;
	recorded: number;
	matched: number;
};

export type MailboxSyncOptions = {
	deadline?: number;
	/** From a push or a new watch; saves a profile call. */
	latestHistoryId?: string;
};

const defaultDeps = {
	now: Date.now,
	isMailboxInUse,
	getProfile,
	listAddedMessages,
	getMessage,
	findRecordedMessages,
	ingest: (delivery: NormalizedDelivery) => ingestAutomationEvent(db, delivery),
	patchGmailState,
	advanceGmailHistoryId,
	enqueueMailboxSync,
	isQuotaError: isGoogleQuotaError,
};
export type MailboxSyncDeps = typeof defaultDeps;

/**
 * Records every message that arrived since the stored history id, which is
 * where a sync continues from: a dropped push costs nothing. A history id
 * Gmail no longer holds (404) resets from the profile, and the gap is lost.
 */
export async function syncMailbox(
	connection: SelectConnection,
	options: MailboxSyncOptions = {},
	deps: MailboxSyncDeps = defaultDeps,
): Promise<MailboxSyncResult> {
	try {
		return await syncOnce(connection, options, deps);
	} catch (error) {
		if (!deps.isQuotaError(error)) throw error;
		console.warn(`[google/gmail] ${connection.id}: over_quota, retrying later`);
		await deps.enqueueMailboxSync(connection.id);
		return { baseline: false, complete: false, recorded: 0, matched: 0 };
	}
}

async function syncOnce(
	connection: SelectConnection,
	{ deadline, latestHistoryId }: MailboxSyncOptions,
	deps: MailboxSyncDeps,
): Promise<MailboxSyncResult> {
	const stopAt = deadline ?? deps.now() + SYNC_TIME_BUDGET_MS;
	const idle = { baseline: false, complete: true, recorded: 0, matched: 0 };

	if (!(await deps.isMailboxInUse(connection))) {
		// A trigger added later must start from new mail.
		const latest = /^\d+$/.test(latestHistoryId ?? "")
			? latestHistoryId
			: (await deps.getProfile(connection.id)).historyId;
		await deps.advanceGmailHistoryId(connection.id, latest as string);
		return idle;
	}

	const resetToNow = async (): Promise<MailboxSyncResult> => {
		const { historyId } = await deps.getProfile(connection.id);
		await deps.patchGmailState(connection.id, { historyId });
		return { ...idle, baseline: true };
	};

	const stored = googleConfigOf(connection.state).gmail?.historyId;
	if (!stored) return resetToNow();

	let position = stored;
	let saved = stored;
	const savePosition = async () => {
		if (position === saved) return;
		await deps.advanceGmailHistoryId(connection.id, position);
		saved = position;
	};

	const handled = new Set<string>();
	let recorded = 0;
	let matched = 0;

	const walk = async (): Promise<"done" | "expired" | "out_of_time"> => {
		let pageToken: string | undefined;
		let mailboxHistoryId: string | undefined;
		for (;;) {
			if (deps.now() >= stopAt) return "out_of_time";
			const page = await deps.listAddedMessages(
				connection.id,
				stored,
				pageToken,
			);
			if (page.expired) return saved === stored ? "expired" : "out_of_time";
			// Mail that arrives while later pages load is newer than the first
			// page's id, so the next run still sees it.
			mailboxHistoryId ??= page.historyId;

			const recordedIds = await deps.findRecordedMessages(
				connection.id,
				page.records.flatMap((record) => record.messages.map((m) => m.id)),
			);
			for (const id of recordedIds) handled.add(id);

			for (const record of page.records) {
				for (const added of record.messages) {
					if (handled.has(added.id) || isOutgoing(added.labelIds)) continue;
					if (deps.now() >= stopAt) return "out_of_time";
					const message = await deps.getMessage(connection.id, added.id);
					if (
						message &&
						!isOutgoing(message.labelIds) &&
						!isOld(message, deps.now())
					) {
						const outcome = await deps.ingest(
							normalizeMessage(connection, message),
						);
						if (outcome.status !== "duplicate") recorded += 1;
						if (outcome.status === "dispatched") matched += outcome.matched;
					}
					handled.add(added.id);
				}
				position = record.id;
			}
			await savePosition();
			pageToken = page.nextPageToken;
			if (!pageToken) {
				position = mailboxHistoryId;
				return "done";
			}
		}
	};

	let end: Awaited<ReturnType<typeof walk>> | "over_quota";
	try {
		end = await walk();
	} catch (error) {
		if (!deps.isQuotaError(error)) throw error;
		end = "over_quota";
	} finally {
		await savePosition();
	}
	if (end === "expired") return resetToNow();

	const complete = end === "done";
	if (!complete) {
		console.warn(
			`[google/gmail] ${connection.id}: ${end} at history ${position}, continuing later`,
		);
		await deps.enqueueMailboxSync(connection.id);
	}
	return { baseline: false, complete, recorded, matched };
}

function isOld(message: GmailMessage, now: number): boolean {
	const receivedAt = Number(message.internalDate);
	return receivedAt > 0 && now - receivedAt > MAX_MESSAGE_AGE_MS;
}

function isOutgoing(labelIds: string[] | null | undefined): boolean {
	return (labelIds ?? []).some((label) => OUTGOING_LABELS.has(label));
}

async function findRecordedMessages(
	connectionId: string,
	messageIds: string[],
): Promise<string[]> {
	const recorded: string[] = [];
	for (let i = 0; i < messageIds.length; i += 500) {
		const rows = await db
			.select({ id: automationEvents.externalEventId })
			.from(automationEvents)
			.where(
				and(
					eq(automationEvents.integrationConnectionId, connectionId),
					eq(automationEvents.provider, "gmail"),
					inArray(
						automationEvents.externalEventId,
						messageIds.slice(i, i + 500),
					),
				),
			);
		for (const row of rows) recorded.push(row.id);
	}
	return recorded;
}

/**
 * Headers and label ids are all a trigger filters on, and all that is stored:
 * the body stays in the mailbox.
 */
export function normalizeMessage(
	connection: SelectConnection,
	message: GmailMessage,
): NormalizedDelivery {
	const from = headerValue(message, "From");
	const to = headerValue(message, "To");
	const cc = headerValue(message, "Cc");
	const subject = headerValue(message, "Subject");
	const fromAddress = parseAddresses(from)[0] ?? null;
	const matchable: GmailMatchableEvent = {
		provider: "gmail",
		eventType: "message.received",
		actorId: fromAddress,
		actorLogin: fromAddress,
		// The body stays in the mailbox; the subject is the filterable text.
		body: null,
		fromAddress,
		toAddresses: [...parseAddresses(to), ...parseAddresses(cc)],
		subject,
		labelIds: message.labelIds ?? [],
		hasAttachment: messageHasAttachment(message),
	};

	return {
		event: {
			organizationId: connection.organizationId,
			integrationConnectionId: connection.id,
			provider: "gmail",
			eventType: "message.received",
			externalEventId: message.id,
			resourceKey: `gmail:${connection.id}:${message.threadId}`,
			title: subject ?? "(no subject)",
			url: `https://mail.google.com/mail/#all/${message.threadId}`,
			actorLogin: matchable.fromAddress,
			actorIsExternal: null,
			payload: {
				id: message.id,
				threadId: message.threadId,
				historyId: message.historyId ?? null,
				internalDate: message.internalDate ?? null,
				labelIds: matchable.labelIds,
				from,
				fromAddress: matchable.fromAddress,
				to,
				cc,
				toAddresses: matchable.toAddresses,
				subject,
				date: headerValue(message, "Date"),
				messageId: headerValue(message, "Message-ID"),
				hasAttachment: matchable.hasAttachment,
			},
		},
		// The connection is one member's mailbox, so only that member's
		// automations may match its messages.
		dispatch: { event: matchable, ownerUserId: connection.connectedByUserId },
	};
}
