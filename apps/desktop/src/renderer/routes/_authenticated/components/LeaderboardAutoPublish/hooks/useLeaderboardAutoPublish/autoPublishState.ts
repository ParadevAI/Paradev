import { getAuthSessionSignal } from "renderer/lib/auth-client";
import type { AutoPublishState } from "./autoPublishSchedule";
import {
	INITIAL_AUTO_PUBLISH_STATE,
	nextPublishRetry,
	PUBLISH_INTERVAL_MS,
} from "./autoPublishSchedule";

const STORAGE_KEY = "leaderboard-auto-publish-v2";

let unsaved: AutoPublishState | undefined;
let host = new AbortController();
let membership = new AbortController();
const queueMembershipChange = createQueue();
export const queuePublish = createQueue();

export function captureJoinScope() {
	return { membership: membershipSignal(), host: host.signal };
}

export function disconnectHost() {
	host.abort();
	host = new AbortController();
}

export function membershipSignal(): AbortSignal {
	return AbortSignal.any([membership.signal, getAuthSessionSignal()]);
}

function createQueue() {
	let queue = Promise.resolve();
	return <T>(run: () => Promise<T>): Promise<T> => {
		const result = queue.then(run);
		queue = result.then(
			() => {},
			() => {},
		);
		return result;
	};
}

type MembershipRequest = (session: AbortSignal) => Promise<unknown>;

function changeMembership<T>(request: MembershipRequest, commit: () => T) {
	const session = getAuthSessionSignal();
	return queueMembershipChange(async () => {
		session.throwIfAborted();
		try {
			await request(session);
		} catch (error) {
			session.throwIfAborted();
			throw error;
		}
		session.throwIfAborted();
		return commit();
	});
}

type Backfill = (
	signal: AbortSignal,
	membership: AbortSignal,
) => Promise<number>;

export async function joinLeaderboard(
	handle: string,
	join: MembershipRequest,
	publish?: Backfill,
) {
	const connection = host.signal;
	// Leave must follow the join mutation, but must not wait for its scan.
	const { backfill } = await changeMembership(join, () => ({
		backfill: publishBackfill(handle, publish, {
			membership: membershipSignal(),
			host: connection,
		}),
	}));
	return backfill;
}

export function leaveLeaderboard(leave: MembershipRequest) {
	return changeMembership(leave, clearAutoPublishState);
}

export async function publishBackfill(
	handle: string,
	publish?: Backfill,
	scope = captureJoinScope(),
) {
	if (scope.membership.aborted)
		return { signal: scope.membership, published: null };
	membership.abort();
	membership = new AbortController();
	const state = {
		...INITIAL_AUTO_PUBLISH_STATE,
		handle,
		pendingBackfill: true,
	};
	writeAutoPublishState(state);
	const signal = membershipSignal();
	if (!publish || scope.host.aborted) return { signal, published: 0 };
	const attempt = AbortSignal.any([signal, scope.host]);
	const published = await queuePublish(async () => {
		if (attempt.aborted) return null;
		try {
			const days = await publish(attempt, signal);
			if (attempt.aborted) return null;
			writeAutoPublishState({
				...state,
				lastPublishedAt: Date.now(),
				pendingBackfill: false,
			});
			return days;
		} catch {
			if (!attempt.aborted) {
				writeAutoPublishState({
					...state,
					retry: nextPublishRetry(state, Date.now()),
				});
			}
			return null;
		}
	});
	return { signal, published: scope.host.aborted ? 0 : published };
}

export function readAutoPublishState(handle: string): AutoPublishState {
	if (unsaved)
		return unsaved.handle === handle ? unsaved : INITIAL_AUTO_PUBLISH_STATE;
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return INITIAL_AUTO_PUBLISH_STATE;
		const parsed = JSON.parse(raw) as Partial<AutoPublishState>;
		if (parsed.handle !== handle) return INITIAL_AUTO_PUBLISH_STATE;
		return {
			handle,
			lastPublishedAt:
				typeof parsed.lastPublishedAt === "number" &&
				Number.isFinite(parsed.lastPublishedAt)
					? parsed.lastPublishedAt
					: 0,
			lastPayloadHash:
				typeof parsed.lastPayloadHash === "string"
					? parsed.lastPayloadHash
					: null,
			pendingBackfill: parsed.pendingBackfill === true,
			retry:
				parsed.retry &&
				Number.isFinite(parsed.retry.at) &&
				Number.isFinite(parsed.retry.delayMs) &&
				parsed.retry.delayMs > 0 &&
				parsed.retry.delayMs <= PUBLISH_INTERVAL_MS
					? parsed.retry
					: undefined,
		};
	} catch {
		return INITIAL_AUTO_PUBLISH_STATE;
	}
}

export function clearAutoPublishState(): void {
	membership.abort();
	membership = new AbortController();
	try {
		localStorage.removeItem(STORAGE_KEY);
		unsaved = undefined;
	} catch {
		unsaved = INITIAL_AUTO_PUBLISH_STATE;
	}
}

export function writeAutoPublishState(state: AutoPublishState): void {
	try {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
		unsaved = undefined;
	} catch {
		unsaved = state;
	}
}
