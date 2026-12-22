import type { Box, BoxProvider } from "../boxes";

const KEPT_MS = 3_000;

/**
 * The provider, with one status call for callers in the same moment. Only a
 * box that is up is kept, for `keptMs`: a box that is down may come up at any
 * time. A wake, a stop and a failed call to the box forget it.
 */
export function withKeptStatus<P extends BoxProvider>(
	boxes: P,
	{
		keptMs = KEPT_MS,
		now = Date.now,
	}: { keptMs?: number; now?: () => number } = {},
): P {
	const asked = new Map<string, Promise<Box | null>>();
	const kept = new Map<string, { box: Box; until: number }>();
	const forget = (agentId: string) => {
		asked.delete(agentId);
		kept.delete(agentId);
	};
	const ask = (agentId: string) => {
		const call = boxes.status(agentId).then(
			(box) => {
				if (asked.get(agentId) === call) {
					forget(agentId);
					if (box) kept.set(agentId, { box, until: now() + keptMs });
				}
				return box;
			},
			(error: unknown) => {
				if (asked.get(agentId) === call) forget(agentId);
				throw error;
			},
		);
		asked.set(agentId, call);
		return call;
	};
	const changing = async <T>(agentId: string, change: () => Promise<T>) => {
		forget(agentId);
		try {
			return await change();
		} finally {
			forget(agentId);
		}
	};
	const forgetOnError =
		<A extends unknown[], T>(
			agentId: string,
			call: (...args: A) => Promise<T>,
		) =>
		async (...args: A) => {
			try {
				return await call(...args);
			} catch (error) {
				forget(agentId);
				throw error;
			}
		};
	return {
		...boxes,
		async status(agentId, opts) {
			if (opts?.fresh) {
				forget(agentId);
				return ask(agentId);
			}
			const last = kept.get(agentId);
			if (last && last.until > now()) return last.box;
			kept.delete(agentId);
			return asked.get(agentId) ?? ask(agentId);
		},
		wake: (agentId, opts) => changing(agentId, () => boxes.wake(agentId, opts)),
		stop: (agentId) => changing(agentId, () => boxes.stop(agentId)),
		destroy: (agentId) => changing(agentId, () => boxes.destroy(agentId)),
		commands(agentId) {
			const commands = boxes.commands(agentId);
			return {
				...commands,
				run: forgetOnError(agentId, (call) => commands.run(call)),
				readFile: forgetOnError(agentId, (path, maxBytes) =>
					commands.readFile(path, maxBytes),
				),
				writeFile: forgetOnError(agentId, (path, bytes) =>
					commands.writeFile(path, bytes),
				),
			};
		},
	};
}
