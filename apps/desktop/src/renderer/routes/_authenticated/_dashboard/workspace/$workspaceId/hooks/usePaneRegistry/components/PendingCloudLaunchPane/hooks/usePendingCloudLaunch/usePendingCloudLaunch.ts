import type { RendererContext } from "@superset/panes";
import { useWorkspaceClient } from "@superset/workspace-client";
import { useEffect, useState } from "react";
import { useTerminalAgentBindings } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceTerminalSessions } from "renderer/hooks/host-service/useWorkspaceTerminalSessions";
import { provisioningSince } from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import { attachCloudTerminal } from "renderer/stores/workspace-creates/pendingCloudLaunch";
import type {
	PaneViewerData,
	PendingCloudLaunchPaneData,
} from "../../../../../../types";
import {
	PENDING_CLOUD_LAUNCH_NO_ANSWER_TIMEOUT_MS,
	PENDING_CLOUD_LAUNCH_TIMEOUT_MS,
} from "./constants";
import { pendingLaunchOutcome } from "./utils/pendingLaunchOutcome";

export function usePendingCloudLaunch({
	ctx,
	workspaceId,
	timeoutMs = PENDING_CLOUD_LAUNCH_TIMEOUT_MS,
	noAnswerTimeoutMs = PENDING_CLOUD_LAUNCH_NO_ANSWER_TIMEOUT_MS,
}: {
	ctx: RendererContext<PaneViewerData>;
	workspaceId: string;
	timeoutMs?: number;
	noAnswerTimeoutMs?: number;
}): void {
	const { terminalId } = ctx.pane.data as PendingCloudLaunchPaneData;
	const { hostUrl } = useWorkspaceClient();
	const [sinceMs] = useState(() => provisioningSince(workspaceId));
	const [nowMs, setNowMs] = useState(sinceMs);
	const bindings = useTerminalAgentBindings(workspaceId, {
		enabled: !!terminalId,
	});
	const terminalSessions = useWorkspaceTerminalSessions(workspaceId, {
		enabled: !!terminalId,
	});
	const [firstAnswer, setFirstAnswer] = useState<{
		hostUrl: string;
		atMs: number;
	} | null>(null);
	const answeredAtMs =
		firstAnswer?.hostUrl === hostUrl ? firstAnswer.atMs : null;
	if (
		terminalSessions.data !== undefined &&
		answeredAtMs === null &&
		terminalSessions.dataUpdatedAt >= sinceMs
	) {
		setFirstAnswer({ hostUrl, atMs: terminalSessions.dataUpdatedAt });
		setNowMs(Math.max(nowMs, terminalSessions.dataUpdatedAt));
	}

	const outcome = pendingLaunchOutcome({
		terminalId,
		terminalListed: !!terminalSessions.data?.sessions.some(
			(session) => session.terminalId === terminalId,
		),
		terminalBinding: terminalId ? bindings.get(terminalId) : undefined,
		sinceMs,
		answeredAtMs,
		nowMs,
		timeoutMs,
		noAnswerTimeoutMs,
	});

	const paneId = ctx.pane.id;
	const tabId = ctx.tab.id;
	const store = ctx.store;
	const { kind } = outcome;
	const untilMs = outcome.kind === "wait" ? outcome.untilMs : null;
	useEffect(() => {
		switch (kind) {
			case "wait": {
				if (untilMs === null) return;
				const timer = setTimeout(
					() => setNowMs(Date.now()),
					Math.max(0, untilMs - Date.now()),
				);
				return () => clearTimeout(timer);
			}
			case "terminal":
				if (!terminalId) return;
				store
					.getState()
					.replaceState((state) =>
						attachCloudTerminal(state, paneId, terminalId),
					);
				return;
			case "drop":
				store.getState().closePane({ tabId, paneId, intent: "remove" });
				return;
			default:
				return kind satisfies never;
		}
	}, [kind, untilMs, store, paneId, tabId, terminalId]);
}
