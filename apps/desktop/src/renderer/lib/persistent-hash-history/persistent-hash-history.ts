import {
	createHistory,
	type HistoryLocation,
	type RouterHistory,
} from "@tanstack/react-router";

const STORAGE_KEY = "router-history";
const MAX_ENTRIES = 100;

type LocationState = HistoryLocation["state"];

// Entries saved without this marker come from builds where `/workspace` was
// the v1 route and v2 lived under `/v2-workspace`.
const ROUTE_SCHEME = 2;

interface PersistedState {
	entries: string[];
	index: number;
	routes?: number;
}

interface HistoryEntry {
	path: string;
	timestamp: number;
}

function loadPersistedState(): PersistedState {
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) {
			const parsed = JSON.parse(raw) as PersistedState;
			if (
				Array.isArray(parsed.entries) &&
				parsed.entries.length > 0 &&
				parsed.entries.every((e) => typeof e === "string" && e.length > 0) &&
				typeof parsed.index === "number"
			) {
				const index = Math.min(
					Math.max(parsed.index, 0),
					parsed.entries.length - 1,
				);
				const entries =
					parsed.routes === ROUTE_SCHEME
						? parsed.entries
						: parsed.entries.map(restoreLegacyEntry);
				return { entries, index };
			}
		}
	} catch {}
	return { entries: ["/"], index: 0 };
}

function persistState(entries: string[], index: number) {
	try {
		const capped =
			entries.length > MAX_ENTRIES
				? entries.slice(entries.length - MAX_ENTRIES)
				: entries;
		const cappedIndex =
			entries.length > MAX_ENTRIES
				? Math.max(0, index - (entries.length - MAX_ENTRIES))
				: index;
		localStorage.setItem(
			STORAGE_KEY,
			JSON.stringify({
				entries: capped,
				index: cappedIndex,
				routes: ROUTE_SCHEME,
			}),
		);
	} catch {}
}

function syncHash(path: string) {
	window.history.replaceState(window.history.state, "", `#${path}`);
}

function createRandomKey(): string {
	return (Math.random() + 1).toString(36).substring(7);
}

function assignKeyAndIndex(
	index: number,
	state?: LocationState,
): LocationState {
	const key = createRandomKey();
	return {
		...(state ?? {}),
		key,
		__TSR_key: key,
		__TSR_index: index,
	};
}

function parseHref(href: string, state: LocationState): HistoryLocation {
	const searchIndex = href.indexOf("?");
	const hashIndex = href.indexOf("#");
	return {
		href,
		pathname: href.substring(
			0,
			hashIndex > 0
				? searchIndex > 0
					? Math.min(hashIndex, searchIndex)
					: hashIndex
				: searchIndex > 0
					? searchIndex
					: href.length,
		),
		hash: hashIndex > -1 ? href.substring(hashIndex) : "",
		search:
			searchIndex > -1
				? href.slice(searchIndex, hashIndex === -1 ? undefined : hashIndex)
				: "",
		state,
	};
}

interface PersistentHashHistory extends RouterHistory {
	getEntries: () => HistoryEntry[];
}

const RETIRED_V1_ROUTE = /^\/(?:project|workspaces?)(?:\/|$|\?)/;

function restoreLegacyEntry(entry: string): string {
	if (RETIRED_V1_ROUTE.test(entry)) return "/";
	return entry.replace(/^\/v2-workspace(s)?(?=\/|$|\?)/, "/workspace$1");
}

export function createPersistentHashHistory(): PersistentHashHistory {
	const persisted = loadPersistedState();

	const entries: string[] = [...persisted.entries];
	const timestamps: number[] = entries.map(() => Date.now());
	const states: LocationState[] = entries.map((_entry, i) =>
		assignKeyAndIndex(i),
	);
	let index = persisted.index;

	const getLocation = () =>
		parseHref(entries[index] ?? "/", states[index] ?? assignKeyAndIndex(index));

	let blockers: Parameters<
		NonNullable<Parameters<typeof createHistory>[0]["setBlockers"]>
	>[0] = [];

	syncHash(entries[index] ?? "/");

	const history = createHistory({
		getLocation,
		getLength: () => entries.length,
		pushState: (path, state) => {
			if (index < entries.length - 1) {
				entries.splice(index + 1);
				timestamps.splice(index + 1);
				states.splice(index + 1);
			}
			entries.push(path);
			timestamps.push(Date.now());
			states.push(state as LocationState);
			index = entries.length - 1;
			syncHash(path);
			persistState(entries, index);
		},
		replaceState: (path, state) => {
			entries[index] = path;
			timestamps[index] = Date.now();
			states[index] = state as LocationState;
			syncHash(path);
			persistState(entries, index);
		},
		back: () => {
			index = Math.max(index - 1, 0);
			syncHash(entries[index] ?? "/");
			persistState(entries, index);
		},
		forward: () => {
			index = Math.min(index + 1, entries.length - 1);
			syncHash(entries[index] ?? "/");
			persistState(entries, index);
		},
		go: (n) => {
			index = Math.min(Math.max(index + n, 0), entries.length - 1);
			syncHash(entries[index] ?? "/");
			persistState(entries, index);
		},
		createHref: (path) =>
			`${window.location.pathname}${window.location.search}#${path}`,
		getBlockers: () => blockers,
		setBlockers: (newBlockers) => {
			blockers = newBlockers;
		},
	});

	// TanStack checks push and replace. Browser history checks the other
	// directions on popstate, which this in-memory stack never receives.
	const { back, forward, go } = history;
	const move = async (
		offset: number,
		action: "BACK" | "FORWARD" | "GO",
		ignoreBlocker: boolean | undefined,
		commit: () => void,
	) => {
		const target = Math.min(Math.max(index + offset, 0), entries.length - 1);
		if (target !== index && !ignoreBlocker && blockers.length) {
			const currentLocation = history.location;
			const nextLocation = parseHref(entries[target], states[target]);
			for (const { blockerFn } of blockers) {
				if (await blockerFn({ currentLocation, nextLocation, action })) return;
			}
			if (history.location !== currentLocation) return;
		}
		commit();
	};

	return Object.assign(history, {
		back: (options?: Parameters<typeof back>[0]) =>
			void move(-1, "BACK", options?.ignoreBlocker, () => back(options)),
		forward: (options?: Parameters<typeof forward>[0]) =>
			void move(1, "FORWARD", options?.ignoreBlocker, () => forward(options)),
		go: (offset: number, options?: Parameters<typeof go>[1]) =>
			void move(offset, "GO", options?.ignoreBlocker, () =>
				go(offset, options),
			),
		getEntries: (): HistoryEntry[] =>
			entries.map((path, i) => ({
				path,
				timestamp: timestamps[i] ?? 0,
			})),
	});
}

export const persistentHistory = createPersistentHashHistory();
