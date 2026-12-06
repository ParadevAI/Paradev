import { agentIsBusy } from "../../page-watch/trigger";
import type { TerminalAgentBinding } from "../../terminal-agents/types";

const PING_EVERY_MS = 5 * 60_000;
// A terminal agent killed mid-turn never sends its Stop hook.
const MAX_QUIET_TURN_MS = 4 * 60 * 60_000;

/** One kind of use that keeps the box running. */
export type BusyCheck = (now: number) => boolean | Promise<boolean>;

export function agentTurnInProgress(
	bindings: () => TerminalAgentBinding[],
): BusyCheck {
	return (now) =>
		bindings().some(
			(binding) =>
				binding.endedAt === undefined &&
				agentIsBusy(binding.lastEventType) &&
				(binding.chatSessionId !== undefined ||
					now - binding.lastEventAt < MAX_QUIET_TURN_MS),
		);
}

export function clientRequestSince(
	lastRequestAt: () => number,
	intervalMs = PING_EVERY_MS,
): BusyCheck {
	return (now) => now - lastRequestAt() < intervalMs;
}

/**
 * Asks the API for more session time each interval the box is in use. The API
 * tops the session up past the next ping, so the box stops soon after its last
 * use, whether or not anyone has the workspace open.
 */
export function startSandboxKeepalive(args: {
	keepalive: (pingsEveryMs: number) => Promise<unknown>;
	busy: BusyCheck[];
	intervalMs?: number;
}): () => void {
	const intervalMs = args.intervalMs ?? PING_EVERY_MS;
	let ticking = false;

	const tick = async () => {
		if (ticking) return;
		ticking = true;
		try {
			const now = Date.now();
			for (const check of args.busy) {
				if (await check(now)) {
					await args.keepalive(intervalMs);
					return;
				}
			}
		} catch (error) {
			console.warn(
				"[sandbox-keepalive] failed:",
				error instanceof Error ? error.message : error,
			);
		} finally {
			ticking = false;
		}
	};

	const timer = setInterval(() => void tick(), intervalMs);
	timer.unref?.();
	return () => clearInterval(timer);
}
