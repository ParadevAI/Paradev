import { observable } from "@trpc/server/observable";

type Listener<E> = (event: E) => void;

interface Run<E> {
	listeners: Set<Listener<E>>;
	last: E | null;
	controller: AbortController;
	finished: Promise<void>;
}

export type StartInstall<E> = (
	emit: (event: E) => void,
	signal: AbortSignal,
) => Promise<E>;

/**
 * One install per tool at a time, owned by the main process. Every screen
 * (onboarding, a chat card, Settings, Try again) joins the running install
 * and gets its latest event, so no two installs touch the same files. A
 * screen that closes only stops listening; only `cancel` stops the install,
 * and an install that comes after it waits for it to stop. An install that
 * reports nothing for `stall.afterMs` is stopped the same way and ends with
 * `stall.event`, so Try again starts a new one instead of joining it. An
 * install that throws ends with `failed`.
 */
export function createSingleInstall<E>({
	cancelled,
	failed,
	stall,
}: {
	cancelled: E;
	failed: E;
	stall?: {
		event: E;
		afterMs: number;
		/** A step that prints no progress, e.g. brew. */
		isQuiet?: (event: E) => boolean;
	};
}) {
	const runs = new Map<string, Run<E>>();
	const watchers = new Map<string, Set<Listener<E>>>();

	const running = (key: string): Run<E> | undefined => {
		const run = runs.get(key);
		return run && !run.controller.signal.aborted ? run : undefined;
	};

	const stop = (run: Run<E>, last: E) => {
		run.controller.abort();
		for (const each of run.listeners) each(last);
		run.listeners.clear();
	};

	const listen = (run: Run<E>, listener: Listener<E>) => {
		if (run.last) listener(run.last);
		run.listeners.add(listener);
		return () => {
			run.listeners.delete(listener);
		};
	};

	return {
		/** Joins the running install, or starts one. */
		join(key: string, start: StartInstall<E>, listener: Listener<E>) {
			const current = running(key);
			if (current) return listen(current, listener);

			const previous = runs.get(key)?.finished ?? Promise.resolve();
			const run: Run<E> = {
				listeners: new Set(),
				last: null,
				controller: new AbortController(),
				finished: Promise.resolve(),
			};
			let stallTimer: ReturnType<typeof setTimeout> | undefined;
			const watchForStall = () => {
				clearTimeout(stallTimer);
				if (!stall || (run.last && stall.isQuiet?.(run.last))) return;
				stallTimer = setTimeout(() => stop(run, stall.event), stall.afterMs);
			};
			const emit = (event: E) => {
				if (run.controller.signal.aborted) return;
				run.last = event;
				watchForStall();
				for (const each of run.listeners) each(event);
			};
			run.finished = previous
				.then(() => {
					if (run.controller.signal.aborted) return;
					watchForStall();
					return start(emit, run.controller.signal).then(emit);
				})
				.catch((error) => {
					console.warn(`[single-install] ${key} install threw:`, error);
					if (!run.controller.signal.aborted) stop(run, failed);
				})
				.finally(() => {
					clearTimeout(stallTimer);
					if (runs.get(key) === run) runs.delete(key);
				});
			runs.set(key, run);
			for (const watcher of watchers.get(key) ?? []) run.listeners.add(watcher);
			return listen(run, listener);
		},

		/** Follows this tool's installs: the running one and any started later. */
		watch(key: string, listener: Listener<E>) {
			const keyWatchers = watchers.get(key) ?? new Set();
			watchers.set(key, keyWatchers);
			keyWatchers.add(listener);
			const current = running(key);
			if (current) {
				if (current.last) listener(current.last);
				current.listeners.add(listener);
			}
			return () => {
				keyWatchers.delete(listener);
				if (keyWatchers.size === 0) watchers.delete(key);
				runs.get(key)?.listeners.delete(listener);
			};
		},

		cancel(key: string) {
			const current = running(key);
			if (current) stop(current, cancelled);
		},
	};
}

/**
 * Streams install events to one screen. `endAtLast` ends the stream at the
 * install's last event; a watch stays open for the installs that follow.
 */
export function installSubscription<E extends { stage: string }>(
	listen: (listener: (event: E) => void) => () => void,
	{ endAtLast = true }: { endAtLast?: boolean } = {},
) {
	return observable<E>((emit) =>
		listen((event) => {
			emit.next(event);
			if (
				endAtLast &&
				(event.stage === "done" ||
					event.stage === "failed" ||
					event.stage === "cancelled")
			) {
				emit.complete();
			}
		}),
	);
}

/** No progress for this long fails an install as "stalled". */
export const INSTALL_STALL_MS = 60_000;
