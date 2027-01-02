import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { i18n } from "@superset/i18n";
import { errorMessage, rawErrorMessage } from "@superset/i18n/errors";
import type { CreatePaneInput, WorkspaceStore } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { workspaceTrpc } from "@superset/workspace-client";
import { eq } from "@tanstack/db";
import { useLiveQuery } from "@tanstack/react-db";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWorkspaceEvent } from "renderer/hooks/host-service/useWorkspaceEvent";
import { useWorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { buildTerminalCommand } from "renderer/lib/terminal/launch-command";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import type {
	TerminalPresetRow,
	WorkspaceRunTerminalState,
} from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal";
import {
	planWorkspaceRunLaunch,
	selectWorkspaceRunDefinition,
} from "shared/workspace-run-definition";
import type { StoreApi } from "zustand/vanilla";
import type { PaneViewerData, TerminalPaneData } from "../../types";
import type { TerminalLauncher } from "../useTerminalLauncher";
import { waitForWorkspaceRunStop } from "./waitForWorkspaceRunStop";
import {
	applyWorkspaceRunLifecycleEvent,
	markStopped,
} from "./workspaceRunLifecycle";

const CTRL_C_INPUT = "\u0003";
const TERMINAL_GONE_ERROR_MESSAGES = [
	"Terminal session not found",
	"Terminal session has exited",
	"Terminal session does not belong to this workspace",
] as const;

function isTerminalGoneError(error: unknown): boolean {
	// Matches server wording, so it must see the raw English message — the
	// translated display string would break this under any other locale.
	const message = rawErrorMessage(error);
	return TERMINAL_GONE_ERROR_MESSAGES.some((terminalMessage) =>
		message.includes(terminalMessage),
	);
}

function makeTerminalPane(
	terminalId: string,
	paneId: string,
): CreatePaneInput<PaneViewerData> & { id: string } {
	return {
		id: paneId,
		kind: "terminal",
		titleOverride: i18n._(
			msg({
				message: "Workspace Run",
			}),
		),
		data: { terminalId } as TerminalPaneData,
	};
}

function findPriorRunPanes(
	state: WorkspaceStore<PaneViewerData>,
	priorRunTerminalIds: ReadonlySet<string>,
): { tabId: string; paneIds: [string, ...string[]] } | null {
	for (let i = state.tabs.length - 1; i >= 0; i--) {
		const tab = state.tabs[i];
		if (!tab) continue;
		const [first, ...rest] = Object.entries(tab.panes)
			.filter(([, pane]) => {
				if (pane.kind !== "terminal") return false;
				const terminalId = (pane.data as TerminalPaneData).terminalId;
				return Boolean(terminalId) && priorRunTerminalIds.has(terminalId);
			})
			.map(([paneId]) => paneId);
		if (first) return { tabId: tab.id, paneIds: [first, ...rest] };
	}
	return null;
}

function getDefinitionId(
	definition: ReturnType<typeof selectWorkspaceRunDefinition>,
): string | undefined {
	if (!definition) return undefined;
	return definition.source === "terminal-preset"
		? definition.presetId
		: definition.projectId;
}

interface UseV2WorkspaceRunArgs {
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	launcher: TerminalLauncher;
	matchedPresets: TerminalPresetRow[];
	resolvePresetCommands: (preset: TerminalPresetRow) => string[];
}

export function useWorkspaceRun({
	store,
	launcher,
	matchedPresets,
	resolvePresetCommands,
}: UseV2WorkspaceRunArgs) {
	const { t } = useLingui();
	const { workspace } = useWorkspace();
	const workspaceId = workspace.id;
	const projectId = workspace.projectId;
	const collections = useCollections();
	const [isPending, setIsPending] = useState(false);
	const isStartingRef = useRef(false);
	const utils = workspaceTrpc.useUtils();
	const writeInputMutation = workspaceTrpc.terminal.writeInput.useMutation();
	const killSessionMutation = workspaceTrpc.terminal.killSession.useMutation();
	const { data: localWorkspaceRows = [] } = useLiveQuery(
		(query) =>
			query
				.from({ workspaceLocalState: collections.workspaceLocalState })
				.where(({ workspaceLocalState }) =>
					eq(workspaceLocalState.workspaceId, workspaceId),
				),
		[collections, workspaceId],
	);
	const localWorkspaceState = localWorkspaceRows[0] ?? null;
	const workspaceRunTerminals = useMemo(
		() => localWorkspaceState?.workspaceRunTerminals ?? {},
		[localWorkspaceState?.workspaceRunTerminals],
	);

	// Session workspaces (null projectId) have no project config; only global
	// terminal presets can define their run.
	const { data: configRunDefinition } =
		workspaceTrpc.config.getWorkspaceRunDefinition.useQuery(
			{ projectId: projectId ?? "" },
			{ enabled: projectId !== null },
		);

	const hostTarget = useWorkspaceHostTarget(workspaceId);
	const isSandbox =
		hostTarget.status === "ready" && hostTarget.kind === "sandbox";
	const isBootRunHost = isSandbox && Boolean(configRunDefinition);
	const { data: sandboxStatus } = workspaceTrpc.sandbox.status.useQuery(
		undefined,
		{ enabled: isBootRunHost },
	);
	const bootRunTerminalId = sandboxStatus?.runTerminalId ?? null;
	const { data: bootRunProcess } =
		workspaceTrpc.terminal.hasRunningProcess.useQuery(
			{ terminalId: bootRunTerminalId ?? "", workspaceId },
			{ enabled: bootRunTerminalId !== null },
		);

	const resolvedMatchedPresets = useMemo(
		() =>
			matchedPresets.map((preset) => ({
				...preset,
				commands: resolvePresetCommands(preset),
			})),
		[matchedPresets, resolvePresetCommands],
	);

	const definition = useMemo(
		() =>
			selectWorkspaceRunDefinition({
				presets: resolvedMatchedPresets,
				configRunCommands: configRunDefinition?.commands,
				configCwd: configRunDefinition?.cwd,
				projectId,
			}),
		[
			configRunDefinition?.commands,
			configRunDefinition?.cwd,
			projectId,
			resolvedMatchedPresets,
		],
	);

	const runningStates = useMemo(
		() =>
			Object.values(workspaceRunTerminals)
				.filter((state) => state.state === "running")
				.sort((a, b) => b.startedAt - a.startedAt),
		[workspaceRunTerminals],
	);
	const runningState = runningStates[0] ?? null;

	const updateWorkspaceRunTerminals = useCallback(
		(updater: (states: Record<string, WorkspaceRunTerminalState>) => void) => {
			if (!collections.workspaceLocalState.get(workspaceId)) return;
			collections.workspaceLocalState.update(workspaceId, (draft) => {
				draft.workspaceRunTerminals ??= {};
				updater(draft.workspaceRunTerminals);
			});
		},
		[collections.workspaceLocalState, workspaceId],
	);

	const bootRunCommand = buildTerminalCommand(configRunDefinition?.commands);
	const adoptBootRun = useCallback(
		(terminalId: string) => {
			if (!projectId) return;
			updateWorkspaceRunTerminals((states) => {
				states[terminalId] ??= {
					terminalId,
					workspaceId,
					state: "running",
					command: bootRunCommand ?? "",
					definitionSource: "project-config",
					definitionId: projectId,
					startedAt: Date.now(),
				};
			});
		},
		[bootRunCommand, projectId, updateWorkspaceRunTerminals, workspaceId],
	);

	const isBootRunLive = bootRunProcess?.running === true;
	useEffect(() => {
		if (!isBootRunLive || !bootRunTerminalId) return;
		if (workspaceRunTerminals[bootRunTerminalId]) return;
		adoptBootRun(bootRunTerminalId);
	}, [adoptBootRun, bootRunTerminalId, isBootRunLive, workspaceRunTerminals]);

	const findLiveBootRun = useCallback(async (): Promise<string | null> => {
		if (!isBootRunHost) return null;
		try {
			const status = await utils.sandbox.status.fetch(undefined, {
				staleTime: 0,
			});
			const terminalId = status.runTerminalId;
			if (!terminalId || workspaceRunTerminals[terminalId]) return null;
			const { running } = await utils.terminal.hasRunningProcess.fetch(
				{ terminalId, workspaceId },
				{ staleTime: 0 },
			);
			return running ? terminalId : null;
		} catch (error) {
			console.warn("[workspace-run] could not read the boot run", error);
			return null;
		}
	}, [isBootRunHost, utils, workspaceId, workspaceRunTerminals]);

	const focusTerminalPane = useCallback(
		(terminalId: string) => {
			const state = store.getState();
			for (const tab of state.tabs) {
				for (const [paneId, pane] of Object.entries(tab.panes)) {
					if (pane.kind !== "terminal") continue;
					if ((pane.data as TerminalPaneData).terminalId !== terminalId)
						continue;
					state.setActivePane({ tabId: tab.id, paneId });
					state.setActiveTab(tab.id);
					return;
				}
			}
			state.addTab({
				id: crypto.randomUUID(),
				panes: [makeTerminalPane(terminalId, crypto.randomUUID())],
			});
		},
		[store],
	);

	const startWorkspaceRun = useCallback(async () => {
		if (isStartingRef.current) return;
		const launch = planWorkspaceRunLaunch(definition);
		if (!definition || !launch) {
			toast.error(
				t({
					message: "No workspace run command configured",
				}),
				{
					description: t({
						message:
							"Add a lifecycle run script in Project Settings or mark a terminal script as the workspace run.",
					}),
				},
			);
			return;
		}

		isStartingRef.current = true;
		setIsPending(true);
		try {
			if (definition.source === "project-config") {
				const bootRunId = await findLiveBootRun();
				if (bootRunId) {
					adoptBootRun(bootRunId);
					focusTerminalPane(bootRunId);
					return;
				}
			}

			// A terminal pane is a "workspace run" pane iff its terminalId is in
			// workspaceRunTerminals. Snapshot before launch so the new terminal
			// we're about to create doesn't itself match.
			const priorRunTerminalIds = new Set(Object.keys(workspaceRunTerminals));
			try {
				const { sessions } = await utils.terminal.list.fetch(
					{ workspaceId },
					{ staleTime: 0 },
				);
				await Promise.allSettled(
					sessions
						.filter((session) => priorRunTerminalIds.has(session.terminalId))
						.map((session) =>
							killSessionMutation.mutateAsync({
								terminalId: session.terminalId,
								workspaceId,
							}),
						),
				);
			} catch (error) {
				console.warn(
					"[workspace-run] could not end earlier run terminals",
					error,
				);
			}

			const terminalIds = launch.commands.map(() => launcher.mint());
			const startedAt = Date.now();
			updateWorkspaceRunTerminals((states) => {
				terminalIds.forEach((terminalId, index) => {
					states[terminalId] = {
						terminalId,
						workspaceId,
						state: "running",
						command: launch.commands[index] ?? "",
						definitionSource: definition.source,
						definitionId: getDefinitionId(definition),
						startedAt,
					};
				});
			});
			const created = await Promise.allSettled(
				terminalIds.map((terminalId, index) =>
					launcher.create({
						terminalId,
						command: launch.commands[index],
						cwd: definition.cwd,
						trackCommandCompletion: true,
					}),
				),
			);
			const failed = created.find(
				(result): result is PromiseRejectedResult =>
					result.status === "rejected",
			);
			if (failed) {
				updateWorkspaceRunTerminals((states) => {
					for (const terminalId of terminalIds) delete states[terminalId];
				});
				await Promise.allSettled(
					terminalIds
						.filter((_, index) => created[index]?.status === "fulfilled")
						.map((terminalId) =>
							killSessionMutation.mutateAsync({ terminalId, workspaceId }),
						),
				);
				throw failed.reason;
			}

			const state = store.getState();
			const [firstPane, ...restPanes] = terminalIds.map((terminalId) =>
				makeTerminalPane(terminalId, crypto.randomUUID()),
			);
			if (!firstPane) return;
			const panes: [typeof firstPane, ...(typeof firstPane)[]] = [
				firstPane,
				...restPanes,
			];

			if (launch.layout === "tabs") {
				for (const pane of panes) {
					state.addTab({ id: crypto.randomUUID(), panes: [pane] });
				}
				return;
			}

			const prior = findPriorRunPanes(state, priorRunTerminalIds);
			if (!prior) {
				state.addTab({ id: crypto.randomUUID(), panes });
				return;
			}

			let lastPaneId =
				prior.paneIds[prior.paneIds.length - 1] ?? prior.paneIds[0];
			panes.forEach((pane, index) => {
				const reusedPaneId = prior.paneIds[index];
				if (reusedPaneId) {
					state.setPaneData({ paneId: reusedPaneId, data: pane.data });
					return;
				}
				state.addPane({
					tabId: prior.tabId,
					pane,
					relativeToPaneId: lastPaneId,
				});
				lastPaneId = pane.id;
			});
			state.setActivePane({ tabId: prior.tabId, paneId: prior.paneIds[0] });
			state.setActiveTab(prior.tabId);
		} catch (error) {
			toast.error(
				t({
					message: "Failed to run workspace command",
				}),
				{
					description: errorMessage(
						error,
						t({
							message: "Unknown error",
						}),
					),
				},
			);
		} finally {
			isStartingRef.current = false;
			setIsPending(false);
		}
	}, [
		adoptBootRun,
		definition,
		findLiveBootRun,
		focusTerminalPane,
		killSessionMutation,
		launcher,
		store,
		t,
		updateWorkspaceRunTerminals,
		utils,
		workspaceId,
		workspaceRunTerminals,
	]);

	const stopTerminal = useCallback(
		async (terminalId: string) => {
			const stopRequestedAt = Date.now();
			updateWorkspaceRunTerminals((states) => {
				const state = states[terminalId];
				if (!state || state.state !== "running") return;
				state.stopRequestedAt = stopRequestedAt;
			});
			try {
				await writeInputMutation.mutateAsync({
					terminalId,
					workspaceId,
					data: CTRL_C_INPUT,
				});
				const stopped = await waitForWorkspaceRunStop(async () => {
					const result = await utils.terminal.hasRunningProcess.fetch(
						{ terminalId, workspaceId },
						{ staleTime: 0 },
					);
					return result.running;
				});
				if (stopped) {
					const stoppedAt = Date.now();
					updateWorkspaceRunTerminals((states) => {
						const state = states[terminalId];
						if (!state || state.state !== "running") return;
						markStopped(state, stoppedAt);
					});
				}
			} catch (error) {
				if (isTerminalGoneError(error)) {
					const stoppedAt = Date.now();
					updateWorkspaceRunTerminals((states) => {
						const state = states[terminalId];
						if (!state || state.state !== "running") return;
						markStopped(state, stoppedAt);
					});
					return;
				}
				updateWorkspaceRunTerminals((states) => {
					const state = states[terminalId];
					if (!state || state.state !== "running") return;
					delete state.stopRequestedAt;
				});
				throw error;
			}
		},
		[updateWorkspaceRunTerminals, utils, workspaceId, writeInputMutation],
	);

	const stopWorkspaceRun = useCallback(async () => {
		if (runningStates.length === 0) return;
		setIsPending(true);
		try {
			const results = await Promise.allSettled(
				runningStates.map((state) => stopTerminal(state.terminalId)),
			);
			const failure = results.find(
				(result): result is PromiseRejectedResult =>
					result.status === "rejected",
			);
			if (failure) {
				toast.error(
					t({
						message: "Failed to stop workspace run command",
					}),
					{
						description: errorMessage(
							failure.reason,
							t({
								message: "Unknown error",
							}),
						),
					},
				);
			}
		} finally {
			setIsPending(false);
		}
	}, [runningStates, stopTerminal, t]);

	const killTerminal = useCallback(
		async (terminalId: string) => {
			try {
				await killSessionMutation.mutateAsync({ terminalId, workspaceId });
				const stoppedAt = Date.now();
				updateWorkspaceRunTerminals((states) => {
					const state = states[terminalId];
					if (!state) return;
					state.stopRequestedAt ??= stoppedAt;
					markStopped(state, stoppedAt, { state: "stopped-by-user" });
				});
			} catch (error) {
				if (isTerminalGoneError(error)) {
					const stoppedAt = Date.now();
					updateWorkspaceRunTerminals((states) => {
						const state = states[terminalId];
						if (!state || state.state !== "running") return;
						markStopped(state, stoppedAt);
					});
					return;
				}
				throw error;
			}
		},
		[killSessionMutation, updateWorkspaceRunTerminals, workspaceId],
	);

	const forceStopWorkspaceRun = useCallback(async () => {
		if (runningStates.length === 0) return;
		setIsPending(true);
		try {
			const results = await Promise.allSettled(
				runningStates.map((state) => killTerminal(state.terminalId)),
			);
			await utils.terminal.list.invalidate({ workspaceId });
			const failure = results.find(
				(result): result is PromiseRejectedResult =>
					result.status === "rejected",
			);
			if (failure) {
				toast.error(
					t({
						message: "Failed to force stop workspace run command",
					}),
					{
						description: errorMessage(
							failure.reason,
							t({
								message: "Unknown error",
							}),
						),
					},
				);
			}
		} finally {
			setIsPending(false);
		}
	}, [killTerminal, runningStates, t, utils, workspaceId]);

	const toggleWorkspaceRun = useCallback(async () => {
		if (runningState) {
			await stopWorkspaceRun();
			return;
		}
		await startWorkspaceRun();
	}, [runningState, startWorkspaceRun, stopWorkspaceRun]);

	useWorkspaceEvent("terminal:lifecycle", workspaceId, (payload) => {
		updateWorkspaceRunTerminals((states) => {
			applyWorkspaceRunLifecycleEvent(states, payload);
		});
	});

	return {
		canForceStop: Boolean(runningState),
		definition,
		forceStopWorkspaceRun,
		isPending,
		isRunning: Boolean(runningState),
		runningState,
		toggleWorkspaceRun,
	};
}
