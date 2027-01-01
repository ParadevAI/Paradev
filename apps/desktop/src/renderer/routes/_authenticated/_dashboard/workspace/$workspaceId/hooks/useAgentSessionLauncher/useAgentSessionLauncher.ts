import { useLingui } from "@lingui/react/macro";
import { acpHarnessForPreset, hostAgentLaunch } from "@superset/chat/core";
import { errorMessage } from "@superset/i18n/errors";
import type { CreatePaneInput, WorkspaceStore } from "@superset/panes";
import { toast } from "@superset/ui/sonner";
import { useWorkspaceClient, workspaceTrpc } from "@superset/workspace-client";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useResolveAcpChatEnabled } from "renderer/hooks/useAcpChatEnabled";
import {
	useAgentConfigs,
	v2AgentConfigsQueryOptions,
} from "renderer/hooks/useAgentConfigs";
import {
	firstHostChatPreset,
	hostChatsWith,
	useAskHostChatSupport,
} from "renderer/hooks/useHostChatSupport";
import { useTerminalAppearance } from "renderer/hooks/useTerminalAppearance";
import { terminalQueryColors } from "renderer/lib/terminal/terminal-query-colors";
import type { StoreApi } from "zustand/vanilla";
import type {
	ChatPaneData,
	PaneViewerData,
	TerminalPaneData,
} from "../../types";
import {
	focusOrAddTerminalPane,
	focusTerminalPane,
} from "../../utils/focusTerminalPane";
import { readLastChatAgent } from "../../utils/lastChatAgent";

export interface CreateNewAgentSessionInput {
	configId: string;
	placement: "split-pane" | "new-tab";
	prompt: string;
	forkSessionId?: string;
	attachments?: Array<{ attachmentId: string; name: string; mimeType: string }>;
	modelId?: string;
	modeId?: string;
}

export type CreateNewAgentSession = (
	input: CreateNewAgentSessionInput,
) => Promise<{ terminalId: string } | null>;

type PlaceChatPane = (pane: CreatePaneInput<PaneViewerData>) => void;

export type OpenNewChat = (
	placement?: PlaceChatPane | "new-tab",
) => Promise<{ terminalId: string } | null>;

export type OpenAgentChat = (
	input: Omit<
		CreateNewAgentSessionInput,
		"forkSessionId" | "prompt" | "placement"
	> & {
		placement: CreateNewAgentSessionInput["placement"] | PlaceChatPane;
		prompt?: string;
		presetId?: string;
	},
) => Promise<{ terminalId: string } | null>;

interface UseAgentSessionLauncherOptions {
	workspaceId: string;
	store: StoreApi<WorkspaceStore<PaneViewerData>>;
}

export function useAgentSessionLauncher({
	workspaceId,
	store,
}: UseAgentSessionLauncherOptions): {
	createNewAgentSession: CreateNewAgentSession;
	openAgentChat: OpenAgentChat;
	openNewChat: OpenNewChat;
	focusAgentTerminal: (terminalId: string) => void;
} {
	const { t } = useLingui();
	const { mutateAsync: runAgent } = workspaceTrpc.agents.run.useMutation();
	const appearance = useTerminalAppearance();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	const { hostUrl } = useWorkspaceClient();
	const { data: agentConfigs } = useAgentConfigs(hostUrl);
	const queryClient = useQueryClient();
	const askHostChatSupport = useAskHostChatSupport();

	const openChatPane = useCallback<OpenAgentChat>(
		async (input) => {
			const configs = await queryClient
				.ensureQueryData(v2AgentConfigsQueryOptions(hostUrl))
				.catch(() => agentConfigs ?? []);
			const config =
				configs.find((entry) => entry.id === input.configId) ??
				configs.find((entry) => entry.presetId === input.presetId);
			const presetId = config?.presetId;
			if (!presetId || !acpHarnessForPreset(presetId)) return null;
			if (presetId === "grok") {
				await hostAgentLaunch(
					{ presetId, chat: true },
					({ agent }) => askHostChatSupport(agent),
					t({ message: "This host needs an update" }),
				);
			} else if (!(await hostChatsWith(presetId, askHostChatSupport)))
				return null;
			const state = store.getState();
			const terminalId = crypto.randomUUID();
			const label = config?.label;
			const pane = {
				kind: "chat-v3" as const,
				data: {
					terminalId,
					sessionId: null,
					agent: { id: presetId },
					// The agent's label is only the starting name; the session's
					// generated title replaces it. titleOverride is for user renames.
					...(label ? { chatTitle: label } : {}),
					...(input.prompt ? { pendingPrompt: input.prompt } : {}),
					...(input.attachments?.length
						? { pendingAttachments: input.attachments }
						: {}),
					...(input.modelId ? { chatModelId: input.modelId } : {}),
					...(input.modeId ? { chatModeId: input.modeId } : {}),
				} satisfies ChatPaneData,
			};
			if (typeof input.placement === "function") {
				input.placement(pane);
			} else if (input.placement === "split-pane" && state.activeTabId) {
				state.addPane({ tabId: state.activeTabId, pane });
			} else {
				state.addTab({ panes: [pane] });
			}
			return { terminalId };
		},
		[queryClient, hostUrl, agentConfigs, store, askHostChatSupport, t],
	);

	const openAgentChat = useCallback<OpenAgentChat>(
		async (input) =>
			(await resolveAcpChatEnabled()) ? openChatPane(input) : null,
		[resolveAcpChatEnabled, openChatPane],
	);

	const openNewChat = useCallback<OpenNewChat>(
		async (placement = "new-tab") => {
			const configs = await queryClient
				.ensureQueryData(v2AgentConfigsQueryOptions(hostUrl))
				.catch(() => agentConfigs ?? []);
			const chatPresetIds = configs
				.map((config) => config.presetId)
				.filter((presetId) => acpHarnessForPreset(presetId));
			const presetId = await firstHostChatPreset(
				[...new Set([readLastChatAgent(), "claude", ...chatPresetIds])].filter(
					(candidate): candidate is string =>
						!!candidate && chatPresetIds.includes(candidate),
				),
				askHostChatSupport,
			);
			if (!presetId) {
				toast.error(
					t({ message: "No installed agent can be opened as a chat" }),
				);
				return null;
			}
			return openChatPane({ configId: "", presetId, placement }).catch(
				(error) => {
					toast.error(errorMessage(error));
					return null;
				},
			);
		},
		[queryClient, hostUrl, agentConfigs, openChatPane, askHostChatSupport, t],
	);

	const createNewAgentSession = useCallback<CreateNewAgentSession>(
		async (input) => {
			try {
				if (!input.forkSessionId) {
					const chat = await openAgentChat(input);
					if (chat) return chat;
				}

				// Host pipeline bakes the prompt into the initialCommand using the
				// agent's argv/stdin transport — no follow-up writeInput needed,
				// no bind-wait race vs. the launching shell.
				const result = await runAgent({
					workspaceId,
					colors: terminalQueryColors(appearance.theme),
					agent: input.configId,
					prompt: input.prompt,
					...(input.attachments?.length
						? {
								attachmentIds: input.attachments.map(
									(attachment) => attachment.attachmentId,
								),
							}
						: {}),
					...(input.modelId ? { model: input.modelId } : {}),
					...(input.modeId ? { mode: input.modeId } : {}),
					...(input.forkSessionId
						? { forkSessionId: input.forkSessionId }
						: {}),
				});
				if (result.kind !== "terminal") {
					toast.error(
						t({
							message: "Selected agent isn't a terminal agent",
						}),
					);
					return null;
				}
				const terminalId = result.sessionId;
				if (focusTerminalPane(store, terminalId)) return { terminalId };
				const state = store.getState();
				const pane = {
					kind: "terminal" as const,
					titleOverride: result.label,
					data: { terminalId } as TerminalPaneData,
				};
				if (input.placement === "split-pane" && state.activeTabId) {
					state.addPane({ tabId: state.activeTabId, pane });
				} else {
					state.addTab({ panes: [pane] });
				}
				return { terminalId };
			} catch (error) {
				const description = errorMessage(
					error,
					t({
						message: "Unknown error",
					}),
				);
				toast.error(
					t({
						message: "Couldn't start agent session",
					}),
					{ description },
				);
				return null;
			}
		},
		[runAgent, store, workspaceId, t, appearance.theme, openAgentChat],
	);

	const focusAgentTerminal = useCallback(
		(terminalId: string) => {
			focusOrAddTerminalPane(store, terminalId);
		},
		[store],
	);

	return {
		createNewAgentSession,
		openAgentChat,
		openNewChat,
		focusAgentTerminal,
	};
}
