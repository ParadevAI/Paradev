import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import type { RendererContext } from "@superset/panes";
import { isLiveCloudWorkspaceStatus } from "@superset/shared/cloud-workspace-status";
import { toast } from "@superset/ui/sonner";
import { useWorkspaceClient } from "@superset/workspace-client";
import { useEffect, useRef, useState } from "react";
import { useTerminalAgentBindings } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceTerminalSessions } from "renderer/hooks/host-service/useWorkspaceTerminalSessions";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import {
	provisionedSince,
	provisioningSince,
} from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import { attachCloudLaunch } from "renderer/stores/workspace-creates/pendingCloudLaunch";
import {
	type PaneViewerData,
	PENDING_CLOUD_LAUNCH_PANE_KIND,
	type PendingCloudLaunchPaneData,
} from "../../../../../../types";
import { ignoreChatTerminal } from "../../../../../../utils/closedChatSessions";
import { useTerminalLauncher } from "../../../../../useTerminalLauncher";
import {
	PENDING_CLOUD_LAUNCH_NO_ANSWER_TIMEOUT_MS,
	PENDING_CLOUD_LAUNCH_TIMEOUT_MS,
} from "../../../../constants";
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
}) {
	const { terminalId, agentId } = ctx.pane.data as PendingCloudLaunchPaneData;
	const { t } = useLingui();
	const { hostUrl } = useWorkspaceClient();
	const rowStatus = useCloudWorkspaces().workspaces?.find(
		(row) => row.id === workspaceId,
	)?.status;
	const provisioning = rowStatus === "provisioning";
	const [sinceMs] = useState(() => provisioningSince(workspaceId));
	const [nowMs, setNowMs] = useState(sinceMs);
	const provisionedAtMs = provisionedSince(workspaceId, provisioning);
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
		provisionedAtMs,
		workspaceFailed:
			!!rowStatus && !provisioning && !isLiveCloudWorkspaceStatus(rowStatus),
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
	const chatSessionId = outcome.kind === "chat" ? outcome.sessionId : null;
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
			case "chat":
				if (!terminalId) return;
				store
					.getState()
					.replaceState((state) =>
						attachCloudLaunch(
							state,
							paneId,
							terminalId,
							chatSessionId ? { sessionId: chatSessionId, agentId } : undefined,
						),
					);
				return;
			case "failed":
				return;
			case "drop":
				store.getState().closePane({ tabId, paneId, intent: "remove" });
				return;
			default:
				return kind satisfies never;
		}
	}, [kind, untilMs, chatSessionId, store, paneId, tabId, terminalId, agentId]);

	const launcher = useTerminalLauncher();
	const [busy, setBusy] = useState(false);
	const busyRef = useRef(false);
	if (kind !== "failed") return undefined;
	const openTerminal = () => {
		if (busyRef.current) return;
		busyRef.current = true;
		setBusy(true);
		launcher
			.create()
			.then((id) => {
				const state = store.getState();
				const pending = state.tabs.some(
					(tab) => tab.panes[paneId]?.kind === PENDING_CLOUD_LAUNCH_PANE_KIND,
				);
				if (!pending) return;
				state.replaceState((layout) => attachCloudLaunch(layout, paneId, id));
				if (terminalId) ignoreChatTerminal(terminalId);
			})
			.catch((error) =>
				toast.error(t({ message: "Failed to create terminal" }), {
					description: errorMessage(error),
				}),
			)
			.finally(() => {
				busyRef.current = false;
				setBusy(false);
			});
	};
	return { busy, onOpenTerminal: openTerminal };
}
