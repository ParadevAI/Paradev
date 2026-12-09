import { create } from "zustand";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";

interface PendingCloudLaunch {
	sessionId: string;
	terminalId: string;
	prompt: string;
	startedAt: number;
}

export interface CloudCreateRequest {
	branch: string | null;
	environmentId: string | null;
	agent: string | null;
	model: string | null;
	effort: string | null;
	attachmentFileIds: string[];
	onCreated?: () => void;
	/** A retry reuses the ids, which the server records once, so it never makes a second box. */
	reuse?: { id: string; sessionId: string | null; terminalId: string | null };
}

interface FailedCloudCreate {
	message: string;
	/** The prompt and follow-ups, for the screen's composer. */
	text: string;
	request: CloudCreateRequest;
	launch: PendingCloudLaunch;
}

interface PendingCloudCreate {
	row: CloudWorkspaceRow | null;
	launch: PendingCloudLaunch | null;
	failure: FailedCloudCreate | null;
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
				const next = {
					...(current ?? { row: null, launch: null, failure: null }),
					...patch,
				};
				return {
					byId:
						next.row || next.launch || next.failure
							? { ...rest, [id]: next }
							: rest,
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
