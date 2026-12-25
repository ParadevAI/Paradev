import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { toast } from "@superset/ui/sonner";
import { useEffect } from "react";
import { getAuthSessionSignal, useAuthToken } from "renderer/lib/auth-client";
import {
	type Awarded,
	buildPayload,
	publishPayload,
} from "renderer/lib/leaderboard";
import { ACHIEVEMENT_NAMES } from "renderer/lib/leaderboard/achievementNames";
import { useLeaderboardOptIn } from "renderer/routes/_authenticated/hooks/useLeaderboardOptIn";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	CHECK_INTERVAL_MS,
	hashPayload,
	isPublishDue,
	nextPublishRetry,
	publishWindowDays,
} from "./autoPublishSchedule";
import {
	disconnectHost,
	membershipSignal,
	queuePublish,
	readAutoPublishState,
	writeAutoPublishState,
} from "./autoPublishState";

function announce(awarded: Awarded): void {
	for (const award of awarded) {
		const name = ACHIEVEMENT_NAMES[award.slug];
		const label = name ? i18n._(name) : award.slug;
		toast.success(
			award.tier > 1
				? i18n._({
						...msg({ message: "Earned {name} ×{tier}" }),
						values: { name: label, tier: award.tier },
					})
				: i18n._({
						...msg({ message: "Earned {name}" }),
						values: { name: label },
					}),
		);
	}
}

export function createAutoPublisher({
	handle,
	activeHostUrl,
	machineId,
	signal: hostSignal,
	build = buildPayload,
	publish = publishPayload,
}: {
	handle: string;
	activeHostUrl: string;
	machineId: string;
	signal: AbortSignal;
	build?: typeof buildPayload;
	publish?: typeof publishPayload;
}) {
	const session = getAuthSessionSignal();
	const initialMembership = membershipSignal();
	const run = async (signal: AbortSignal, membership: AbortSignal) => {
		if (signal.aborted) return;

		const state = readAutoPublishState(handle);
		if (initialMembership.aborted && state.handle !== handle) return;
		const now = Date.now();
		if (!isPublishDue(state, now)) return;

		try {
			const payload = await build(
				activeHostUrl,
				publishWindowDays(state, now),
				signal,
			);
			if (signal.aborted) return;
			const hash = hashPayload(payload);
			if (hash !== state.lastPayloadHash) {
				if (state.lastPayloadHash !== null) {
					state.lastPayloadHash = null;
					writeAutoPublishState(state);
				}
				const { awarded } = await publish(
					machineId,
					payload,
					signal,
					membership,
				);
				if (signal.aborted) return;
				announce(awarded);
			}
			writeAutoPublishState({
				handle,
				lastPublishedAt: Date.now(),
				lastPayloadHash: hash,
				pendingBackfill: false,
			});
		} catch (error) {
			if (signal.aborted) return;
			writeAutoPublishState({
				...state,
				handle,
				retry: nextPublishRetry(state, Date.now()),
			});
			if (!state.retry) {
				toast.error(
					i18n._(
						msg({
							message:
								"Couldn’t publish leaderboard usage. We’ll retry automatically.",
						}),
					),
				);
			}
			console.warn("[leaderboard] auto-publish failed (will retry):", error);
		}
	};

	let pending: Promise<void> | undefined;
	return () => {
		if (pending) return pending;
		const membership = membershipSignal();
		const signal = AbortSignal.any([hostSignal, membership, session]);
		pending = queuePublish(() => run(signal, membership)).finally(() => {
			pending = undefined;
		});
		return pending;
	};
}

export function useLeaderboardAutoPublish(): void {
	const { activeHostUrl, machineId } = useLocalHostService();
	const { handle } = useLeaderboardOptIn();
	const token = useAuthToken();

	useEffect(() => {
		if (activeHostUrl && machineId) return disconnectHost;
	}, [activeHostUrl, machineId]);

	useEffect(() => {
		if (!token || !handle || !activeHostUrl || !machineId) return;
		const controller = new AbortController();
		const maybePublish = createAutoPublisher({
			handle,
			activeHostUrl,
			machineId,
			signal: controller.signal,
		});

		void maybePublish();
		const timer = setInterval(() => void maybePublish(), CHECK_INTERVAL_MS);
		const onVisibility = () => {
			if (!document.hidden) void maybePublish();
		};
		document.addEventListener("visibilitychange", onVisibility);
		window.addEventListener("focus", onVisibility);

		return () => {
			controller.abort();
			clearInterval(timer);
			document.removeEventListener("visibilitychange", onVisibility);
			window.removeEventListener("focus", onVisibility);
		};
	}, [token, handle, activeHostUrl, machineId]);
}
