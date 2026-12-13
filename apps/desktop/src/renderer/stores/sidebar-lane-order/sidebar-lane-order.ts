import { create } from "zustand";
import { persist } from "zustand/middleware";

export const SIDEBAR_LANES = ["pinned", "workspaces", "sessions"] as const;

export type SidebarBuiltinLaneKey = (typeof SIDEBAR_LANES)[number];
export type SidebarCustomLaneKey = `custom:${string}`;
export type SidebarLaneKey = SidebarBuiltinLaneKey | SidebarCustomLaneKey;

const SIDEBAR_LANE_ORDER_STORAGE_KEY = "sidebar-lane-order";
const CUSTOM_LANE_PREFIX = "custom:";
/**
 * Custom lanes belong to an organization and the order does not, so entries
 * of other organizations stay in the list. This bounds them.
 */
const CUSTOM_LANE_ENTRY_LIMIT = 200;

export const customLaneKey = (laneId: string): SidebarCustomLaneKey =>
	`${CUSTOM_LANE_PREFIX}${laneId}`;

export const isCustomLaneKey = (
	value: unknown,
): value is SidebarCustomLaneKey =>
	typeof value === "string" &&
	value.length > CUSTOM_LANE_PREFIX.length &&
	value.startsWith(CUSTOM_LANE_PREFIX);

export const customLaneIdOf = (lane: SidebarLaneKey): string | null =>
	isCustomLaneKey(lane) ? lane.slice(CUSTOM_LANE_PREFIX.length) : null;

const isBuiltinLaneKey = (value: unknown): value is SidebarBuiltinLaneKey =>
	SIDEBAR_LANES.includes(value as SidebarBuiltinLaneKey);

export const isSidebarLaneKey = (value: unknown): value is SidebarLaneKey =>
	isBuiltinLaneKey(value) || isCustomLaneKey(value);

export function sanitizeSidebarLaneOrder(persisted: unknown): SidebarLaneKey[] {
	const stored = Array.isArray(persisted) ? persisted : [];
	const known = [...new Set(stored.filter(isSidebarLaneKey))];
	return [...known, ...SIDEBAR_LANES.filter((lane) => !known.includes(lane))];
}

/** A custom lane with no stored position goes just above the Projects lane. */
function withCustomLanes(
	order: SidebarLaneKey[],
	customLanes: readonly SidebarCustomLaneKey[],
): SidebarLaneKey[] {
	const missing = customLanes.filter((lane) => !order.includes(lane));
	if (missing.length === 0) return order;
	const next = [...order];
	next.splice(next.indexOf("workspaces"), 0, ...missing);
	return next;
}

/** The lanes to show, in order: the built-in ones and `customLanes`. */
export function resolveSidebarLaneOrder(
	order: SidebarLaneKey[],
	customLanes: readonly SidebarCustomLaneKey[],
): SidebarLaneKey[] {
	return withCustomLanes(order, customLanes).filter(
		(lane) => isBuiltinLaneKey(lane) || customLanes.includes(lane),
	);
}

export function moveSidebarLane(
	order: SidebarLaneKey[],
	lane: SidebarLaneKey,
	target: SidebarLaneKey,
): SidebarLaneKey[] {
	const targetIndex = order.indexOf(target);
	if (lane === target || targetIndex === -1 || !order.includes(lane)) {
		return order;
	}
	const next = order.filter((candidate) => candidate !== lane);
	next.splice(targetIndex, 0, lane);
	return next;
}

export function placeSidebarLaneAbove(
	order: SidebarLaneKey[],
	lane: SidebarLaneKey,
	target: SidebarLaneKey,
): SidebarLaneKey[] {
	const next = order.filter((candidate) => candidate !== lane);
	const targetIndex = next.indexOf(target);
	next.splice(targetIndex === -1 ? next.length : targetIndex, 0, lane);
	return next;
}

function withinEntryLimit(
	order: SidebarLaneKey[],
	customLanes: readonly SidebarCustomLaneKey[],
): SidebarLaneKey[] {
	let excess = order.filter(isCustomLaneKey).length - CUSTOM_LANE_ENTRY_LIMIT;
	if (excess <= 0) return order;
	return order.filter((lane) => {
		if (excess <= 0 || !isCustomLaneKey(lane) || customLanes.includes(lane)) {
			return true;
		}
		excess -= 1;
		return false;
	});
}

interface SidebarLaneOrderState {
	order: SidebarLaneKey[];
	/** `customLanes` are the current organization's lanes, for every action. */
	moveLane: (
		lane: SidebarLaneKey,
		target: SidebarLaneKey,
		customLanes: readonly SidebarCustomLaneKey[],
	) => void;
	placeLaneAbove: (
		lane: SidebarCustomLaneKey,
		target: SidebarLaneKey,
		customLanes: readonly SidebarCustomLaneKey[],
	) => void;
	removeLane: (lane: SidebarCustomLaneKey) => void;
}

/** Built-in lanes plus a capped list of custom lane keys, per profile. */
export const useSidebarLaneOrderStore = create<SidebarLaneOrderState>()(
	persist(
		(set) => ({
			order: [...SIDEBAR_LANES],
			moveLane: (lane, target, customLanes) =>
				set((state) => ({
					order: moveSidebarLane(
						withCustomLanes(state.order, customLanes),
						lane,
						target,
					),
				})),
			placeLaneAbove: (lane, target, customLanes) =>
				set((state) => ({
					order: withinEntryLimit(
						placeSidebarLaneAbove(
							withCustomLanes(state.order, customLanes),
							lane,
							target,
						),
						[...customLanes, lane],
					),
				})),
			removeLane: (lane) =>
				set((state) => ({
					order: state.order.filter((candidate) => candidate !== lane),
				})),
		}),
		{
			name: SIDEBAR_LANE_ORDER_STORAGE_KEY,
			version: 1,
			partialize: ({ order }) => ({ order }),
			merge: (persisted, current) => ({
				...current,
				order: sanitizeSidebarLaneOrder(
					(persisted as { order?: unknown } | undefined)?.order,
				),
			}),
		},
	),
);
