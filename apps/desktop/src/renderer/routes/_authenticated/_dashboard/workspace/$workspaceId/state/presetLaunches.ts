import { useStore } from "zustand";
import { createStore } from "zustand/vanilla";

const launches = createStore<ReadonlyMap<string, Promise<void>>>(
	() => new Map(),
);

function track(key: string, start: () => Promise<void>): Promise<void> {
	const existing = launches.getState().get(key);
	if (existing) return existing;

	const result = Promise.resolve()
		.then(start)
		.finally(() => {
			const remaining = new Map(launches.getState());
			remaining.delete(key);
			launches.setState(remaining, true);
		});
	launches.setState(new Map(launches.getState()).set(key, result), true);
	return result;
}

const presetKey = (workspaceId: string, presetId: string) =>
	`preset:${workspaceId}:${presetId}`;
const terminalKey = (terminalId: string) => `terminal:${terminalId}`;

export function runPresetOnce(
	workspaceId: string,
	presetId: string,
	start: () => Promise<void>,
) {
	return track(presetKey(workspaceId, presetId), start);
}

export async function waitForPresetTerminalCreations(
	creations: readonly Promise<string>[],
	showTerminals: (ids: [string, ...string[]]) => void,
	target?: { isOpen: () => boolean; close: (id: string) => Promise<unknown> },
): Promise<void> {
	let firstFailure: { error: unknown } | undefined;
	const results = await Promise.allSettled(
		creations.map((creation) =>
			creation.catch((error: unknown) => {
				firstFailure ??= { error };
				throw error;
			}),
		),
	);
	const ids = results.flatMap((result) =>
		result.status === "fulfilled" ? [result.value] : [],
	);
	const [first, ...rest] = ids;
	if (first !== undefined) {
		if (!target || target.isOpen()) {
			showTerminals([first, ...rest]);
		} else {
			// No pane will mount for a closed target, so release the sessions here.
			const closures = await Promise.allSettled(
				ids.map(async (terminalId) => {
					try {
						await target.close(terminalId);
					} catch (error) {
						console.warn("Failed to kill terminal for closed preset tab", {
							terminalId,
							error,
						});
						throw error;
					}
				}),
			);
			const failure = closures.find((closure) => closure.status === "rejected");
			if (failure && !firstFailure) throw failure.reason;
		}
	}
	if (firstFailure) throw firstFailure.error;
}

export function usePresetStarting(workspaceId: string, presetId: string) {
	return useStore(launches, (pending) =>
		pending.has(presetKey(workspaceId, presetId)),
	);
}

export function startPresetTerminal(
	terminalId: string,
	start: () => Promise<void>,
) {
	return track(terminalKey(terminalId), start);
}

export function usePresetTerminalStarting(terminalId: string) {
	return useStore(launches, (pending) => pending.has(terminalKey(terminalId)));
}

export function afterPresetTerminalStart(
	terminalId: string,
	onSettled: () => void,
) {
	const pending = launches.getState().get(terminalKey(terminalId));
	if (pending) void pending.then(onSettled, onSettled);
	else onSettled();
}
