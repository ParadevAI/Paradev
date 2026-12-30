import { create } from "zustand";
import { persist } from "zustand/middleware";

export const SIDEBAR_LANES = ["pinned", "workspaces", "sessions"] as const;

export type SidebarLaneKey = (typeof SIDEBAR_LANES)[number];

const SIDEBAR_LANE_ORDER_STORAGE_KEY = "sidebar-lane-order";

const isSidebarLaneKey = (value: unknown): value is SidebarLaneKey =>
	SIDEBAR_LANES.includes(value as SidebarLaneKey);

export function sanitizeSidebarLaneOrder(persisted: unknown): SidebarLaneKey[] {
	const stored = Array.isArray(persisted) ? persisted : [];
	const known = [...new Set(stored.filter(isSidebarLaneKey))];
	return [...known, ...SIDEBAR_LANES.filter((lane) => !known.includes(lane))];
}

export type SidebarLaneSide = "before" | "after";

export function moveSidebarLane(
	order: SidebarLaneKey[],
	lane: SidebarLaneKey,
	target: SidebarLaneKey,
	side: SidebarLaneSide,
): SidebarLaneKey[] {
	if (lane === target || !order.includes(target) || !order.includes(lane)) {
		return order;
	}
	const next = order.filter((candidate) => candidate !== lane);
	next.splice(next.indexOf(target) + (side === "after" ? 1 : 0), 0, lane);
	return next;
}

interface SidebarLaneOrderState {
	order: SidebarLaneKey[];
	moveLane: (
		lane: SidebarLaneKey,
		target: SidebarLaneKey,
		side: SidebarLaneSide,
	) => void;
}

/** A fixed-size singleton per profile. */
export const useSidebarLaneOrderStore = create<SidebarLaneOrderState>()(
	persist(
		(set) => ({
			order: [...SIDEBAR_LANES],
			moveLane: (lane, target, side) =>
				set((state) => ({
					order: moveSidebarLane(state.order, lane, target, side),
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
