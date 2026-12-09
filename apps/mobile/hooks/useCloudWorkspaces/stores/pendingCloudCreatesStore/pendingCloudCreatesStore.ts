import { create } from "zustand";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";

interface PendingCloudLaunch {
	sessionId: string;
	terminalId: string;
	prompt: string;
	startedAt: number;
}

interface PendingCloudCreate {
	row: CloudWorkspaceRow | null;
	launch: PendingCloudLaunch | null;
}

interface PendingCloudCreatesStore {
	byId: Record<string, PendingCloudCreate>;
	put: (id: string, patch: Partial<PendingCloudCreate>) => void;
}

export const usePendingCloudCreatesStore = create<PendingCloudCreatesStore>()(
	(set) => ({
		byId: {},
		put: (id, patch) =>
			set(({ byId: { [id]: current, ...rest } }) => {
				const next = { ...(current ?? { row: null, launch: null }), ...patch };
				return {
					byId: next.row || next.launch ? { ...rest, [id]: next } : rest,
				};
			}),
	}),
);

export function withPendingCloudCreates(
	rows: CloudWorkspaceRow[],
	organizationId: string,
): CloudWorkspaceRow[] {
	const unlisted = Object.values(
		usePendingCloudCreatesStore.getState().byId,
	).flatMap(({ row }) =>
		row?.organizationId === organizationId &&
		!rows.some((listed) => listed.id === row.id)
			? [row]
			: [],
	);
	return unlisted.length === 0 ? rows : [...unlisted, ...rows];
}
