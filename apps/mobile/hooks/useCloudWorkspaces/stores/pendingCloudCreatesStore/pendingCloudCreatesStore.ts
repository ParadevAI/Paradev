import type { MachineSize } from "@superset/shared/billing";
import { create } from "zustand";
import type { CloudWorkspaceRow } from "../../useCloudWorkspaces";

interface PendingCloudLaunch {
	sessionId: string;
	terminalId: string;
	prompt: string;
	startedAt: number;
}

export interface CloudCreateRequest {
	/** Omitted: the API names the workspace. */
	name?: string;
	branch: string | null;
	/** Unset = the environment's size, else the plan's default. */
	machineSize?: MachineSize | null;
	environmentId: string;
	agent: string | null;
	model: string | null;
	effort: string | null;
	/** The permission mode a chat starts in. */
	mode?: string | null;
	attachmentFileIds: string[];
	/** The app wrote the prompt, so a failed create does not hand it back on Home. */
	isAppPrompt?: boolean;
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
	/** The API answered the create, so every list it sends from now on names the workspace. */
	created: boolean;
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
						created: false,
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

/** The pending row may go once the create succeeded and a list the screen already has names the workspace. */
export function pendingRowDone(
	pending: Pick<PendingCloudCreate, "row" | "created"> | undefined,
	listed: boolean,
): boolean {
	return !!pending?.row && pending.created && listed;
}
