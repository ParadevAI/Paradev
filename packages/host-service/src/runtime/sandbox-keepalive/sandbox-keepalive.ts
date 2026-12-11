import { agentIsBusy } from "../../page-watch/trigger";
import type { TerminalAgentBinding } from "../../terminal-agents/types";

// Use can begin a minute before the session ends, so look often and ping rarely.
const TICK_MS = 60_000;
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

/**
 * Asks the API for more session time while the box is in use. The API tops
 * the session up past the next ping, so the box stops soon after its last
 * use, whether or not anyone has the workspace open. A client request pings
 * at once.
 */
export function startSandboxKeepalive(args: {
	keepalive: (pingsEveryMs: number) => Promise<unknown>;
	busy: BusyCheck[];
	tickMs?: number;
	pingEveryMs?: number;
}): { noteClientRequest: () => void; stop: () => void } {
	const pingEveryMs = args.pingEveryMs ?? PING_EVERY_MS;
	let lastPingAt = Number.NEGATIVE_INFINITY;
	let lastRequestAt = Number.NEGATIVE_INFINITY;
	let ticking = false;
	const busy: BusyCheck[] = [
		(now) => now - lastRequestAt < pingEveryMs,
		...args.busy,
	];

	const tick = async () => {
		const now = Date.now();
		if (ticking || now - lastPingAt < pingEveryMs) return;
		ticking = true;
		try {
			for (const check of busy) {
				if (await check(now)) {
					await args.keepalive(pingEveryMs);
					lastPingAt = now;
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

	const timer = setInterval(() => void tick(), args.tickMs ?? TICK_MS);
	timer.unref?.();
	return {
		noteClientRequest: () => {
			lastRequestAt = Date.now();
			void tick();
		},
		stop: () => clearInterval(timer),
	};
}
