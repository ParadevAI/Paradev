import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { toast } from "@superset/ui/sonner";
import { useEffect } from "react";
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
	signal,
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
	let inFlight = false;
	return async () => {
		if (signal.aborted || inFlight) return;

		const state = readAutoPublishState(handle);
		const now = Date.now();
		if (!isPublishDue(state, now)) return;

		inFlight = true;
		try {
			const payload = await build(activeHostUrl, publishWindowDays(state, now));
			if (signal.aborted) return;
			const hash = hashPayload(payload);
			if (hash !== state.lastPayloadHash) {
				const { awarded } = await publish(machineId, payload, signal);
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
		} finally {
			inFlight = false;
		}
	};
}

export function useLeaderboardAutoPublish(): void {
	const { activeHostUrl, machineId } = useLocalHostService();
	const { handle } = useLeaderboardOptIn();

	useEffect(() => {
		if (!handle || !activeHostUrl || !machineId) return;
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
	}, [handle, activeHostUrl, machineId]);
}
