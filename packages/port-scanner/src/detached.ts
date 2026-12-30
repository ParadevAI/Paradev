import type { ProcessTableEntry } from "./scanner.ts";
import { readTerminalIdsFromEnv } from "./terminal-env.ts";

export type TerminalEnvReader = (
	pids: number[],
	signal?: AbortSignal,
) => Promise<Map<number, string | null>>;

/** Bound the ancestor walk; a real process chain is never this deep. */
const MAX_ANCESTOR_DEPTH = 64;
const ENV_REFRESH_MS = 30_000;

interface CachedEnvironment {
	identity: string;
	terminalId: string | null;
	readAt: number;
	retryPending: boolean;
}

/**
 * Attributes processes that live outside every session's process tree to the
 * terminal whose environment they inherited.
 *
 * Agents routinely start dev servers detached: Claude Code's background Bash
 * and Codex's background shells spawn with a fresh session and no controlling
 * TTY, and once the wrapper shell exits the server is reparented to PID 1.
 * The ppid walk from the terminal's shell can't see it, but every descendant
 * still carries SUPERSET_TERMINAL_ID.
 *
 * A process whose environment is unreadable inherits the nearest ancestor's
 * ID. This covers processes that clobber their argv area on macOS.
 */
export class DetachedProcessResolver {
	private readonly readEnv: TerminalEnvReader;
	private cachedEnvironments = new Map<number, CachedEnvironment>();

	constructor(readEnv: TerminalEnvReader = readTerminalIdsFromEnv) {
		this.readEnv = readEnv;
	}

	clearCache(): void {
		this.cachedEnvironments.clear();
	}

	/**
	 * Maps candidate PIDs outside `excludePids` to registered terminal IDs.
	 * With no candidates specified, checks the full table.
	 */
	async resolve({
		table,
		excludePids,
		terminalIds,
		candidatePids,
		listenerKeys,
		signal,
	}: {
		table: ProcessTableEntry[];
		excludePids: Set<number>;
		terminalIds: Set<string>;
		candidatePids?: number[];
		listenerKeys?: Map<number, string | null>;
		signal?: AbortSignal;
	}): Promise<Map<number, string>> {
		const resolved = new Map<number, string>();
		if (terminalIds.size === 0) return resolved;

		const processByPid = new Map(table.map((entry) => [entry.pid, entry]));

		const candidates = new Set(
			(candidatePids ?? [...processByPid.keys()]).filter(
				(pid) => processByPid.has(pid) && !excludePids.has(pid),
			),
		);

		const envPids = new Set(candidates);
		if (candidatePids) {
			for (const pid of candidates) {
				let parent = processByPid.get(pid)?.ppid;
				for (
					let depth = 1;
					depth < MAX_ANCESTOR_DEPTH && parent !== undefined && parent > 1;
					depth++
				) {
					const entry = processByPid.get(parent);
					if (!entry) break;
					if (!excludePids.has(parent)) envPids.add(parent);
					parent = entry.ppid;
				}
			}
		}
		const terminalIdByPid = listenerKeys
			? await this.readCachedEnvironments(
					envPids,
					processByPid,
					listenerKeys,
					signal,
				)
			: envPids.size > 0
				? await this.readEnv([...envPids], signal)
				: new Map<number, string | null>();

		const memo = new Map<number, string | null>();
		const lookup = (startPid: number): string | null => {
			const path: number[] = [];
			let pid = startPid;
			let found: string | null = null;
			for (let depth = 0; depth < MAX_ANCESTOR_DEPTH; depth++) {
				const memoized = memo.get(pid);
				if (memoized !== undefined) {
					found = memoized;
					break;
				}
				path.push(pid);
				const terminalId = terminalIdByPid.get(pid) ?? null;
				if (terminalId !== null) {
					found = terminalId;
					break;
				}
				const ppid = processByPid.get(pid)?.ppid;
				if (ppid === undefined || ppid <= 1 || ppid === pid) break;
				pid = ppid;
			}
			for (const visited of path) memo.set(visited, found);
			return found;
		};

		for (const pid of candidates) {
			const terminalId = lookup(pid);
			if (terminalId !== null && terminalIds.has(terminalId)) {
				resolved.set(pid, terminalId);
			}
		}
		return resolved;
	}

	private async readCachedEnvironments(
		pids: Set<number>,
		processByPid: Map<number, ProcessTableEntry>,
		listenerKeys: Map<number, string | null>,
		signal?: AbortSignal,
	): Promise<Map<number, string | null>> {
		const now = performance.now();
		const values = new Map<number, string | null>();
		const nextCache = new Map<number, CachedEnvironment>();
		const toRead = new Map<number, string | undefined>();
		for (const pid of pids) {
			const processIdentity = processByPid.get(pid)?.identity;
			const listenerKey = listenerKeys.get(pid);
			const identity =
				processIdentity && listenerKey !== null
					? JSON.stringify([processIdentity, listenerKey])
					: undefined;
			const cached = this.cachedEnvironments.get(pid);
			if (
				identity &&
				cached?.identity === identity &&
				!cached.retryPending &&
				now - cached.readAt < ENV_REFRESH_MS
			) {
				values.set(pid, cached.terminalId);
				nextCache.set(pid, cached);
			} else {
				toRead.set(pid, identity);
			}
		}

		if (toRead.size > 0) {
			const fresh = await this.readEnv([...toRead.keys()], signal);
			for (const [pid, identity] of toRead) {
				const terminalId = fresh.get(pid) ?? null;
				values.set(pid, terminalId);
				if (!identity) continue;
				const previous = this.cachedEnvironments.get(pid);
				const wasRetry =
					previous?.identity === identity && previous.retryPending;
				nextCache.set(pid, {
					identity,
					terminalId,
					readAt: now,
					retryPending: terminalId === null && !wasRetry,
				});
			}
		}
		signal?.throwIfAborted();
		this.cachedEnvironments = nextCache;
		return values;
	}
}
