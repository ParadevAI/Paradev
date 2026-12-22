import { agentIsBusy } from "../../page-watch/trigger";
import type { TerminalAgentBinding } from "../../terminal-agents/types";

// Use can begin a minute before the session ends, so look often and ping rarely.
const TICK_MS = 60_000;
const PING_EVERY_MS = 5 * 60_000;
// A terminal agent killed mid-turn never sends its Stop hook.
const MAX_QUIET_TURN_MS = 4 * 60 * 60_000;

/** One kind of use that keeps the box running. */
export type BusyCheck = (now: number) => boolean | Promise<boolean>;

async function kindsInUse(
	checks: Record<string, BusyCheck>,
	now: number,
): Promise<string[]> {
	const kinds: string[] = [];
	for (const [kind, check] of Object.entries(checks)) {
		try {
			if (await check(now)) kinds.push(kind);
		} catch (error) {
			console.warn(
				`[sandbox-keepalive] ${kind} check failed:`,
				error instanceof Error ? error.message : error,
			);
		}
	}
	return kinds;
}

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
	keepalive: (ping: {
		pingsEveryMs: number;
		busy: string[];
	}) => Promise<unknown>;
	busy: Record<string, BusyCheck>;
	tickMs?: number;
	pingEveryMs?: number;
}): { noteClientRequest: () => void; stop: () => void } {
	const pingEveryMs = args.pingEveryMs ?? PING_EVERY_MS;
	let lastPingAt = Number.NEGATIVE_INFINITY;
	let lastRequestAt = Number.NEGATIVE_INFINITY;
	let ticking = false;
	const checks: Record<string, BusyCheck> = {
		client_request: (now) => now - lastRequestAt < pingEveryMs,
		...args.busy,
	};

	const tick = async () => {
		const now = Date.now();
		if (ticking || now - lastPingAt < pingEveryMs) return;
		ticking = true;
		try {
			const busy = await kindsInUse(checks, now);
			if (busy.length === 0) return;
			await args.keepalive({ pingsEveryMs: pingEveryMs, busy });
			lastPingAt = now;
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
