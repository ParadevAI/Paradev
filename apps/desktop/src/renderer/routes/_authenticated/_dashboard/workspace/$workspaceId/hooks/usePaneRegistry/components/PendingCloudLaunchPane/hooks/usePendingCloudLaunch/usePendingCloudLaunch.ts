import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import type { RendererContext } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { useWorkspaceClient, workspaceTrpc } from "@superset/workspace-client";
import { useEffect, useState } from "react";
import { useTerminalAgentBindings } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { useWorkspaceTerminalSessions } from "renderer/hooks/host-service/useWorkspaceTerminalSessions";
import { provisioningSince } from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import { attachCloudLaunch } from "renderer/stores/workspace-creates/pendingCloudLaunch";
import type {
	PaneViewerData,
	PendingCloudLaunchPaneData,
} from "../../../../../../types";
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
	const { terminalId, agentId, launchPrompt } = ctx.pane
		.data as PendingCloudLaunchPaneData;
	const { t } = useLingui();
	const { hostUrl } = useWorkspaceClient();
	const target = useWorkspaceHostTarget(workspaceId);
	const provisioning =
		target.status === "ready" &&
		target.kind === "sandbox" &&
		target.provisioning;
	const [sinceMs] = useState(() => provisioningSince(workspaceId));
	const [nowMs, setNowMs] = useState(sinceMs);
	const [readyAtMs, setReadyAtMs] = useState(provisioning ? null : sinceMs);
	if (provisioning !== (readyAtMs === null)) {
		setReadyAtMs(provisioning ? null : Date.now());
	}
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
		readyAtMs,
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

	const { mutateAsync: runAgent } = workspaceTrpc.agents.run.useMutation();
	const launcher = useTerminalLauncher();
	const [busy, setBusy] = useState(false);
	const swapTo = (failMessage: string, start: () => Promise<string>) => {
		setBusy(true);
		start()
			.then((id) =>
				store
					.getState()
					.replaceState((state) => attachCloudLaunch(state, paneId, id)),
			)
			.catch((error) =>
				toast.error(failMessage, { description: errorMessage(error) }),
			)
			.finally(() => setBusy(false));
	};
	if (kind !== "failed") return undefined;
	return {
		busy,
		onRetry: () =>
			swapTo(t({ message: "Couldn't start agent session" }), async () => {
				const result = await runAgent({
					workspaceId,
					agent: agentId,
					prompt: launchPrompt ?? "",
					surface: "terminal",
				});
				return result.sessionId;
			}),
		onOpenTerminal: () =>
			swapTo(t({ message: "Failed to create terminal" }), () =>
				launcher.create(),
			),
	};
}
