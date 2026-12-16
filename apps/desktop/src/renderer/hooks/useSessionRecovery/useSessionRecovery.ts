import { useEffect, useRef } from "react";
import { useOnlineStatus } from "renderer/hooks/useOnlineStatus";
import { authClient, useAuthToken } from "renderer/lib/auth-client";

export const SESSION_RECOVERY_BASE_DELAY_MS = 15_000;
export const SESSION_RECOVERY_MAX_DELAY_MS = 5 * 60_000; // cap backoff at 5 min
export const SESSION_RECOVERY_MAX_ATTEMPTS = 12; // ~40 min of retries, then idle until a user-driven focus/visibility event

/**
 * Delay (ms) before the next session-recovery attempt, or `null` once the
 * attempt budget is spent (stop polling until a user-driven event re-arms it).
 *
 * Exponential backoff from the base delay, capped, with ±50% jitter. The cap
 * stops a long outage from triggering endless polling; the jitter keeps a
 * fleet of stuck clients from synchronizing into waves that trip Vercel's DDoS
 * mitigation. `random` is injectable so the jitter is deterministic in tests.
 */
export function nextRecoveryDelayMs(
	attemptsMade: number,
	random: number = Math.random(),
): number | null {
	if (attemptsMade >= SESSION_RECOVERY_MAX_ATTEMPTS) {
		return null;
	}
	const step = Math.max(1, attemptsMade);
	const backoff = Math.min(
		SESSION_RECOVERY_BASE_DELAY_MS * 2 ** (step - 1),
		SESSION_RECOVERY_MAX_DELAY_MS,
	);
	// Symmetric ±50% jitter (0.5x–1.5x, centered on the backoff), clamped to the
	// max delay — retries spread across the full band instead of biasing down.
	return Math.min(backoff * (0.5 + random), SESSION_RECOVERY_MAX_DELAY_MS);
}

function isSessionRejected(error: { status?: number } | null) {
	return error?.status === 401 || error?.status === 403;
}

export function isSessionRecovering({
	hasLocalToken,
	isOnline,
	hasUser,
	error,
}: {
	hasLocalToken: boolean;
	isOnline: boolean;
	hasUser: boolean;
	error: { status?: number } | null;
}): boolean {
	return (
		hasLocalToken &&
		isOnline &&
		!hasUser &&
		!!error &&
		!isSessionRejected(error)
	);
}

export function useSessionRecovery() {
	return useSessionRecoveryState(authClient.useSession());
}

export function useSessionRecoveryState(
	state: ReturnType<typeof authClient.useSession>,
) {
	const { data: session, error, isPending, isRefetching, refetch } = state;
	const isOnline = useOnlineStatus();
	const token = useAuthToken();
	const hasLocalToken = !!token;
	const isRecovering = isSessionRecovering({
		hasLocalToken,
		isOnline,
		hasUser: !!session?.user,
		error,
	});

	const isRestoring =
		!isSessionRejected(error) &&
		(isPending ||
			isRecovering ||
			(isRefetching && !session?.user && hasLocalToken));

	const attempts = useRef({ token, count: 0 });
	useEffect(() => {
		// Better Auth clears the error while refetching. Keep the budget across
		// that gap, but never carry it over to a different token.
		if (attempts.current.token !== token || !isRestoring) {
			attempts.current = { token, count: 0 };
		}
		if (!isRecovering || isRefetching) return;

		const retry = () => {
			void refetch().catch((error) => {
				console.warn("[auth] session recovery refetch failed", error);
			});
		};

		if (attempts.current.count === 0) {
			attempts.current.count = 1;
			retry();
			return;
		}

		const delay = nextRecoveryDelayMs(attempts.current.count);
		let timer =
			delay === null
				? undefined
				: window.setTimeout(() => {
						attempts.current.count++;
						retry();
					}, delay);
		const resetAndRetry = () => {
			window.clearTimeout(timer);
			// Better Auth may already be refetching on visibility change.
			// Let that render cancel this fallback before it starts another read.
			attempts.current.count = 1;
			timer = window.setTimeout(retry, 0);
		};
		// Better Auth owns the visibility read. Only restart the backoff budget.
		const resetBudget = () => {
			if (document.visibilityState === "visible") attempts.current.count = 1;
		};
		document.addEventListener("visibilitychange", resetBudget);
		window.addEventListener("focus", resetAndRetry);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("focus", resetAndRetry);
			document.removeEventListener("visibilitychange", resetBudget);
		};
	}, [token, isRecovering, isRestoring, isRefetching, refetch]);

	return {
		hasLocalToken,
		isOnline,
		isRestoring,
		isRecovering,
		refetch,
		session,
	};
}
