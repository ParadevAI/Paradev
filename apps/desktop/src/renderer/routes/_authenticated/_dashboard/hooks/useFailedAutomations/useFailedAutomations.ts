import type { SelectAutomationRun } from "@superset/db/schema";
import { useCallback, useEffect, useMemo } from "react";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	activeFailures,
	type Failure,
	isUnseen,
	useAutomationFailuresStore,
} from "renderer/stores/automation-failures";

// Realtime nudges keep it current; this bounds staleness from a missed one.
const LATEST_RUNS_STALE_MS = 10 * 60_000;

type Run = Pick<SelectAutomationRun, "automationId" | "status" | "createdAt">;
function asFailure(run: Run): Failure | undefined {
	if (run.status !== "skipped_offline" && run.status !== "dispatch_failed")
		return;
	return {
		automationId: run.automationId,
		status: run.status,
		at: new Date(run.createdAt).getTime(),
	};
}

export interface AutomationLastRun {
	status: SelectAutomationRun["status"];
	/** createdAt as epoch ms; NaN-free (unparseable rows are dropped). */
	at: number;
	/** The run's host or cloud workspace; both open at the same route. */
	workspaceId: string | null;
	sessionKind: SelectAutomationRun["sessionKind"];
	chatSessionId: string | null;
	terminalSessionId: string | null;
}

interface FailedAutomations {
	/** Most recent run per automation, with its workspace/session links. */
	lastRunById: Map<string, AutomationLastRun>;
	/** Automations whose most recent run failed. */
	failedIds: Set<string>;
	/** How many of the current user's failures the user hasn't seen yet. */
	myFailedCount: number;
	markMyFailuresSeen: (runs: Run[]) => void;
}

export function useFailedAutomations(): FailedAutomations {
	const { data: session } = authClient.useSession();
	const currentUserId = session?.user?.id;
	const markFailuresSeen = useAutomationFailuresStore(
		(s) => s.markFailuresSeen,
	);

	const { data: runRows = [] } = cloudTrpc.automation.latestRuns.useQuery(
		undefined,
		{ staleTime: LATEST_RUNS_STALE_MS },
	);

	const {
		lastRunById,
		failedIds,
		myFailures: ownedFailures,
	} = useMemo(() => {
		const lastRunById = new Map<string, AutomationLastRun>();
		const failedIds = new Set<string>();
		const myFailures: Failure[] = [];
		for (const run of runRows) {
			const at = new Date(run.createdAt).getTime();
			if (!Number.isFinite(at)) continue;
			lastRunById.set(run.automationId, {
				status: run.status,
				at,
				workspaceId: run.v2WorkspaceId ?? run.cloudWorkspaceId ?? null,
				sessionKind: run.sessionKind ?? null,
				chatSessionId: run.chatSessionId ?? null,
				terminalSessionId: run.terminalSessionId ?? null,
			});
			const failure = asFailure(run);
			if (!failure) continue;
			failedIds.add(run.automationId);
			if (currentUserId && run.ownerUserId === currentUserId) {
				myFailures.push(failure);
			}
		}
		return { lastRunById, failedIds, myFailures };
	}, [runRows, currentUserId]);

	const { data: active } = cloudTrpc.automation.list.useQuery(undefined, {
		enabled: ownedFailures.length > 0,
		staleTime: LATEST_RUNS_STALE_MS,
	});
	const myFailures = useMemo(
		() => activeFailures(ownedFailures, active),
		[ownedFailures, active],
	);
	const myFailedCount = useAutomationFailuresStore(
		(state) => myFailures.filter((run) => isUnseen(state, run)).length,
	);

	useEffect(() => {
		if (
			active &&
			myFailures.length &&
			useAutomationFailuresStore.getState().seenOnPage.size
		)
			markFailuresSeen(myFailures, []);
	}, [active, myFailures, markFailuresSeen]);

	const markMyFailuresSeen = useCallback(
		(runs: Run[]) => {
			const shown = runs.flatMap((run) => asFailure(run) ?? []);
			if (shown.length && myFailures.length)
				markFailuresSeen(myFailures, shown);
		},
		[myFailures, markFailuresSeen],
	);

	return { lastRunById, failedIds, myFailedCount, markMyFailuresSeen };
}
