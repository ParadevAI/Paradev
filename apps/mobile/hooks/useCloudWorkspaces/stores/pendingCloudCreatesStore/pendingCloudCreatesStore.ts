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
	reuse?: { id: string; launch: PendingCloudLaunch };
}

interface FailedCloudCreate {
	message: string;
	text: string;
	request: CloudCreateRequest;
	launch: PendingCloudLaunch;
}

interface PendingCloudCreate {
	row: CloudWorkspaceRow | null;
	launch: PendingCloudLaunch | null;
	failure: FailedCloudCreate | null;
	draft: string | null;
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
					...(current ?? {
						row: null,
						launch: null,
						failure: null,
						draft: null,
					}),
					...patch,
				};
				return {
					byId:
						next.row || next.launch || next.failure || next.draft
							? { ...rest, [id]: next }
							: rest,
				};
			}),
	}),
);

/** Rows of creates the fetched list does not name yet; a create it names drops its pending row. */
export function withPendingCloudCreates(
	rows: CloudWorkspaceRow[],
	organizationId: string,
): CloudWorkspaceRow[] {
	const { byId, put } = usePendingCloudCreatesStore.getState();
	for (const listed of rows)
		if (byId[listed.id]?.row) put(listed.id, { row: null });
	const unlisted = Object.values(byId).flatMap(({ row }) =>
		row?.organizationId === organizationId &&
		!rows.some((listed) => listed.id === row.id)
			? [row]
			: [],
	);
	return unlisted.length === 0 ? rows : [...unlisted, ...rows];
}
