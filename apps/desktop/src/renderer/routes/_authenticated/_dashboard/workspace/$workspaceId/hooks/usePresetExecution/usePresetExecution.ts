import { useLingui } from "@lingui/react/macro";
import { acpHarnessForPreset } from "@superset/chat/core";
import type { CreatePaneInput, Pane, WorkspaceStore } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { workspaceTrpc } from "@superset/workspace-client";
import { useLiveQuery } from "@tanstack/react-db";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import {
	useAgentConfigs,
	v2AgentConfigsQueryOptions,
} from "renderer/hooks/useAgentConfigs";
import { useIsAgentPresetEnabled } from "renderer/hooks/useIsAgentPresetEnabled";
import {
	findLinkedAgent,
	resolvePresetLaunchCommands,
} from "renderer/lib/agent-launch-command";
import { getPresetLaunchPlan } from "renderer/lib/preset-launch/preset-launch";
import { buildTerminalCommand } from "renderer/lib/terminal/launch-command";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import type { TerminalPresetRow } from "renderer/routes/_authenticated/providers/CollectionsProvider/dashboardSidebarLocal";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { toAbsoluteWorkspacePath } from "shared/absolute-paths";
import { filterMatchingPresetsForProject } from "shared/preset-project-targeting";
import { getPresetsForTriggerField } from "shared/preset-trigger-selection";
import { quote } from "shell-quote";
import type { StoreApi } from "zustand/vanilla";
import {
	runPresetOnce,
	waitForPresetTerminalCreations,
} from "../../state/presetLaunches";
import type { PaneViewerData, TerminalPaneData } from "../../types";
import type { OpenAgentChat } from "../useAgentSessionLauncher";
import type { TerminalLauncher } from "../useTerminalLauncher";
import { launchPresetTab } from "./utils/launchPresetTab";
import { isLinkedPresetLaunchable } from "./utils/linkedPresetGating";

function makeTerminalPane(
	terminalId: string,
	titleOverride?: string,
): CreatePaneInput<PaneViewerData> {
	return {
		kind: "terminal",
		titleOverride,
		data: { terminalId } as TerminalPaneData,
	};
}

function resolveTarget(executionMode: TerminalPresetRow["executionMode"]) {
	return executionMode === "split-pane" || executionMode === "sequential"
		? "active-tab"
		: "new-tab";
}

function normalizePresetCwd(cwd: string | undefined): string | undefined {
	const trimmed = cwd?.trim();
	return trimmed ? trimmed : undefined;
}

function isTerminalPane(
	pane: Pane<PaneViewerData> | null | undefined,
): pane is Pane<TerminalPaneData> {
	return pane?.kind === "terminal";
}

function getActiveTerminalPane(state: WorkspaceStore<PaneViewerData>) {
	const active = state.getActivePane();
	if (!active || !isTerminalPane(active.pane)) return null;
	return {
		tabId: active.tabId,
		paneId: active.pane.id,
		terminalId: active.pane.data.terminalId,
		titleOverride: active.pane.titleOverride,
	};
}

function buildFocusedTerminalCommand({
	command,
	cwd,
	worktreePath,
}: {
	command: string;
	cwd: string | undefined;
	worktreePath: string | undefined;
}) {
	// Sequential presets write into an already-running shell, so the preset
	// directory has to be applied as shell input instead of session metadata.
	if (!cwd) return command;
	const resolvedCwd = worktreePath
		? toAbsoluteWorkspacePath(worktreePath, cwd)
		: cwd;
	return `cd ${quote([resolvedCwd])} && ${command}`;
}

interface UseV2PresetExecutionArgs {
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
	linkedStores: StoreApi<WorkspaceStore<PaneViewerData>>[];
	launcher: TerminalLauncher;
	openAgentChat: OpenAgentChat;
}

export function usePresetExecution({
	store,
	linkedStores,
	launcher,
	openAgentChat,
}: UseV2PresetExecutionArgs) {
	const { t } = useLingui();
	const { workspace } = useWorkspace();
	const workspaceId = workspace.id;
	const projectId = workspace.projectId;
	const collections = useCollections();
	const workspaceQuery = workspaceTrpc.workspace.get.useQuery(
		{ id: workspaceId },
		{
			refetchOnWindowFocus: false,
		},
	);
	const sendToTerminal = workspaceTrpc.terminal.send.useMutation();
	const workspaceClient = workspaceTrpc.useUtils().client;

	const { data: storedPresets = [] } = useLiveQuery(
		(query) =>
			query
				.from({ terminalPresets: collections.terminalPresets })
				.orderBy(({ terminalPresets }) => terminalPresets.tabOrder),
		[collections],
	);

	// Read host agent configs from the host service — same data source as the
	// /settings/agents page, so user edits there propagate here. The hook is
	// already invalidated by mutations in the agents settings page.
	const { activeHostUrl } = useLocalHostService();
	const { data: agents = [] } = useAgentConfigs(activeHostUrl);
	const { data: unfilteredAgents } = useQuery({
		...v2AgentConfigsQueryOptions(activeHostUrl),
		enabled: !!activeHostUrl,
	});
	const isAgentPresetEnabled = useIsAgentPresetEnabled();
	const allPresets = useMemo(
		() =>
			storedPresets.filter((preset) =>
				isLinkedPresetLaunchable(
					preset,
					unfilteredAgents,
					isAgentPresetEnabled,
				),
			),
		[storedPresets, unfilteredAgents, isAgentPresetEnabled],
	);

	const matchedPresets = useMemo(
		() => filterMatchingPresetsForProject(allPresets, projectId),
		[allPresets, projectId],
	);
	const newTabPresets = useMemo(
		() => getPresetsForTriggerField(allPresets, "applyOnNewTab", projectId),
		[allPresets, projectId],
	);

	// `useAgentConfigs` is the cached source of truth for agent configs
	// (`staleTime: Infinity`, invalidated on every Settings → Agents mutation),
	// so resolving against the in-memory `agents` array is correct and
	// synchronous. Re-fetching via the host-service client on every call would
	// duplicate that query and pin this function async, which forced the
	// previous consumer (`useWorkspaceRun`) into a re-render cycle.
	const resolvePresetCommands = useCallback(
		(preset: TerminalPresetRow): string[] =>
			resolvePresetLaunchCommands(preset, agents),
		[agents],
	);

	const launchPreset = useCallback(
		async (
			preset: TerminalPresetRow,
			options?: { target?: "new-tab" | "active-tab" },
		) => {
			if (
				!isLinkedPresetLaunchable(
					preset,
					unfilteredAgents,
					isAgentPresetEnabled,
				)
			) {
				return;
			}
			const state = store.getState();
			const activeTabId = state.activeTabId;
			const target = options?.target ?? resolveTarget(preset.executionMode);
			const title = preset.name || undefined;
			const commands = resolvePresetCommands(preset);
			const activeTerminal =
				target === "active-tab" && preset.executionMode === "sequential"
					? getActiveTerminalPane(state)
					: null;
			// Sequential mode is one shell command sent to one terminal; every
			// other grouped mode keeps one command per terminal session.
			const launchCommands =
				preset.executionMode === "sequential"
					? [buildTerminalCommand(commands)].flatMap((command) =>
							command === null ? [] : [command],
						)
					: commands;
			const cwd = normalizePresetCwd(preset.cwd);
			const createTerminal = (command?: string) =>
				launcher.create({ command, cwd });

			const terminalTarget = activeTabId
				? {
						isOpen: () => store.getState().getTab(activeTabId) !== null,
						close: (terminalId: string) =>
							workspaceClient.terminal.killSession.mutate({
								terminalId,
								workspaceId,
							}),
					}
				: undefined;
			const showInActiveTab = ([first, ...rest]: [string, ...string[]]) => {
				const pane = makeTerminalPane(first, title);
				const otherPanes = rest.map((id) => makeTerminalPane(id, title));
				if (!activeTabId) {
					store.getState().addTab({ panes: [pane, ...otherPanes] });
				} else {
					for (const candidate of [pane, ...otherPanes]) {
						store.getState().addPane({ tabId: activeTabId, pane: candidate });
					}
				}
			};

			const plan = getPresetLaunchPlan({
				mode: preset.executionMode,
				target,
				commandCount: launchCommands.length,
				hasActiveTab: !!activeTabId,
				hasActiveTerminal: !!activeTerminal,
			});

			const linkedAgent = findLinkedAgent(agents, preset.agentId);
			const tryChat =
				linkedAgent && acpHarnessForPreset(linkedAgent.presetId)
					? (place?: Parameters<OpenAgentChat>[1]) =>
							openAgentChat(
								{
									configId: linkedAgent.id,
									presetId: linkedAgent.presetId,
									placement:
										plan === "active-tab-single" ? "split-pane" : "new-tab",
								},
								place,
							)
					: undefined;

			// Multi-pane plans start every session in parallel
			// before any of them land in the store, so background tabs (e.g.
			// new-tab-per-command, where each addTab flips activeTabId and only
			// the last tab ever mounts) still get their PTY + initial command —
			// host-service buffers PTY output until the user clicks the tab and
			// the pane finally mounts and attaches the WS.
			try {
				switch (plan) {
					case "active-terminal": {
						const command = launchCommands[0];
						if (!activeTerminal || !command) break;
						await sendToTerminal.mutateAsync({
							terminalId: activeTerminal.terminalId,
							workspaceId,
							text: buildFocusedTerminalCommand({
								command,
								cwd,
								worktreePath: workspaceQuery.data?.worktreePath,
							}),
							submit: true,
						});
						if (title && !activeTerminal.titleOverride?.trim()) {
							// Reused terminals keep their existing pane, so apply the
							// first preset label explicitly instead of relying on creation
							// metadata. Once a pane has a label, later preset runs must not
							// rename it.
							state.setPaneTitleOverride({
								tabId: activeTerminal.tabId,
								paneId: activeTerminal.paneId,
								titleOverride: title,
							});
						}
						break;
					}

					case "new-tab-single": {
						await launchPresetTab({
							store,
							linkedStores,
							launcher,
							command: launchCommands[0],
							cwd,
							title,
							tryChat,
						});
						break;
					}

					case "new-tab-multi-pane": {
						await waitForPresetTerminalCreations(
							launchCommands.length > 0
								? launchCommands.map((command) => createTerminal(command))
								: [createTerminal()],
							([first, ...rest]) =>
								state.addTab({
									panes: [
										makeTerminalPane(first, title),
										...rest.map((id) => makeTerminalPane(id, title)),
									],
								}),
						);
						break;
					}

					case "new-tab-per-command": {
						await waitForPresetTerminalCreations(
							launchCommands.map((command) => createTerminal(command)),
							(ids) => {
								for (const terminalId of ids) {
									state.addTab({
										panes: [makeTerminalPane(terminalId, title)],
									});
								}
							},
						);
						break;
					}

					case "active-tab-single": {
						if (await tryChat?.()) break;
						await waitForPresetTerminalCreations(
							[createTerminal(launchCommands[0])],
							showInActiveTab,
							terminalTarget,
						);
						break;
					}

					case "active-tab-multi-pane": {
						await waitForPresetTerminalCreations(
							launchCommands.length > 0
								? launchCommands.map((command) => createTerminal(command))
								: [createTerminal()],
							showInActiveTab,
							terminalTarget,
						);
						break;
					}
				}
			} catch (err) {
				console.error("[usePresetExecution] Failed to execute preset:", err);
				toast.error(
					t({
						message: "Failed to run terminal script",
					}),
					{
						description:
							err instanceof Error
								? err.message
								: t({
										message: "Terminal session creation failed.",
									}),
					},
				);
			}
		},
		[
			store,
			linkedStores,
			launcher,
			resolvePresetCommands,
			t,
			workspaceId,
			workspaceQuery.data?.worktreePath,
			sendToTerminal,
			workspaceClient,
			agents,
			unfilteredAgents,
			isAgentPresetEnabled,
			openAgentChat,
		],
	);

	const executePreset = useCallback(
		(
			preset: TerminalPresetRow,
			options?: { target?: "new-tab" | "active-tab" },
		) =>
			runPresetOnce(workspaceId, preset.id, () =>
				launchPreset(preset, options),
			),
		[workspaceId, launchPreset],
	);

	return {
		matchedPresets,
		newTabPresets,
		executePreset,
		resolvePresetCommands,
	};
}
