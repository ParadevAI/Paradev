import { useLingui } from "@lingui/react/macro";
import { Composer, type ComposerHandle } from "@superset/composer";
import { errorMessage } from "@superset/i18n/errors";
import { getPresetById } from "@superset/shared/host-agent-presets";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { type Href, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import type { PromptInputMessage } from "@/components/ai-elements/prompt-input";
import { usePendingCloudCreatesStore } from "@/hooks/useCloudWorkspaces";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { waitForPrepared } from "@/lib/attachments/swapPrepared";
import { awaitAttachmentUploads } from "@/lib/attachments/upload";
import { errorCopy } from "@/lib/errors";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { posthog } from "@/lib/posthog";
import { useCloudSettings } from "@/screens/(authenticated)/(home)/hooks/useCloudSettings";
import { useIsCloudAgentEnabled } from "@/screens/(authenticated)/(home)/hooks/useIsCloudAgentEnabled";
import {
	agentLaunchPresetId,
	useAgentLaunchPreferences,
} from "@/screens/(authenticated)/hooks/useAgentLaunchPreferences";
import { useAttachmentsSheet } from "@/screens/(authenticated)/hooks/useAttachmentsSheet";
import { useAttachmentUploads } from "@/screens/(authenticated)/hooks/useAttachmentUploads";
import { useCloudFailureAlert } from "@/screens/(authenticated)/hooks/useCloudFailureAlert";
import { useComposerDraft } from "@/screens/(authenticated)/hooks/useComposerDraft";
import { useCreateCloudWorkspace } from "@/screens/(authenticated)/hooks/useCreateCloudWorkspace";
import { useCreateTerminalWorkspace } from "@/screens/(authenticated)/hooks/useCreateTerminalWorkspace";
import { useHostAgentConfigs } from "@/screens/(authenticated)/hooks/useHostAgentConfigs";
import { usePasteAttachments } from "@/screens/(authenticated)/hooks/usePasteAttachments";
import { useReopenComposerOnReturn } from "@/screens/(authenticated)/hooks/useReopenComposerOnReturn";
import { useStartMode } from "@/screens/(authenticated)/hooks/useStartMode";
import { HOME_DRAFT_KEY } from "@/screens/(authenticated)/stores/composerDraftsStore";
import { logChatTiming } from "@/screens/(authenticated)/workspace/[id]/hooks/useChatTimingLog";
import { useComposerFocusStore } from "../../stores/composerFocusStore";
import { useAgentIconUri } from "./hooks/useAgentIconUri";
import { useHeldSend } from "./hooks/useHeldSend";
import { useNewChatTargets } from "./hooks/useNewChatTargets";
import { useScreenShown } from "./hooks/useScreenShown";
import { useNewSessionPreferencesStore } from "./stores/newSessionPreferencesStore";
import { cloudSettingsControl } from "./utils/cloudSettingsControl";
import { sendReadiness } from "./utils/sendReadiness";

/** The built-in preset a cloud workspace launches, in the shape a host config has. */
function cloudAgentConfig(
	agentId: string | null,
	isCloudAgentEnabled: (agentId: string) => boolean,
) {
	// A preset picked for a laptop may not exist in the sandbox image.
	const wanted = agentId && isCloudAgentEnabled(agentId) ? agentId : "claude";
	const preset = getPresetById(wanted);
	return preset
		? {
				presetId: preset.presetId,
				label: preset.label,
				iconId: preset.presetId,
			}
		: undefined;
}

export function NewChatWidget({
	workspaces,
}: {
	workspaces: HostWorkspaceItem[];
}) {
	const { t } = useLingui();
	const router = useRouter();
	const composerRef = useRef<ComposerHandle>(null);

	// Whether the composer was open when a sheet took first responder, so it is
	// restored only when it actually was.
	const wasExpanded = useRef(false);
	const reopenComposerOnReturn = useReopenComposerOnReturn(composerRef);
	const pushSheet = (href: Href) => {
		if (wasExpanded.current) reopenComposerOnReturn();
		router.push(href);
	};
	const draft = useComposerDraft(HOME_DRAFT_KEY);
	const openAttachmentsSheet = useAttachmentsSheet(HOME_DRAFT_KEY);
	const addPasted = usePasteAttachments(HOME_DRAFT_KEY);
	const uploads = useAttachmentUploads(HOME_DRAFT_KEY);

	// What was typed here last time, pinned at mount: a starting value handed to
	// the composer as it is set up, never a binding.
	const [initialDraft] = useState(() => draft.readText());
	const refused = usePendingCloudCreatesStore(
		(state) => state.byId[HOME_DRAFT_KEY]?.draft,
	);
	useEffect(() => {
		if (!refused) return;
		composerRef.current?.appendDraft(refused);
		usePendingCloudCreatesStore.getState().put(HOME_DRAFT_KEY, { draft: null });
	}, [refused]);

	const agentId = useNewSessionPreferencesStore((state) => state.agentId);
	const baseBranch = useNewSessionPreferencesStore((state) => state.baseBranch);
	const setBaseBranch = useNewSessionPreferencesStore(
		(state) => state.setBaseBranch,
	);

	const { place, selectedTarget, targetsAnswer, targetsError, retryTargets } =
		useNewChatTargets(workspaces);
	const isCloudTarget = place?.kind === "cloud";
	const isSessionTarget = selectedTarget?.projectId === null;
	const cloud = useCloudSettings(
		isCloudTarget ? (selectedTarget?.projectId ?? null) : null,
		{ enabled: isCloudTarget },
	);
	const { environment: selectedEnvironment, environmentsQuery } = cloud;
	const readiness = sendReadiness({
		hasTarget: selectedTarget !== null,
		targets: targetsAnswer,
		environments: isCloudTarget ? environmentsQuery : null,
	});

	const { data: branchData } = useQuery({
		queryKey: [
			"host-service",
			"branches",
			selectedTarget?.hostUrl ?? null,
			selectedTarget?.projectId ?? null,
			"",
		],
		enabled: selectedTarget !== null && !isSessionTarget && !isCloudTarget,
		networkMode: "always" as const,
		queryFn: async () => {
			if (!selectedTarget?.projectId) return null;
			return getHostServiceClientByUrl(
				selectedTarget.hostUrl,
			).workspaceCreation.searchBranches.query({
				projectId: selectedTarget.projectId,
				limit: 50,
				refresh: true,
			});
		},
	});

	const createTerminalWorkspace = useCreateTerminalWorkspace();
	const isCloudAgentEnabled = useIsCloudAgentEnabled();
	const createCloudWorkspace = useCreateCloudWorkspace();
	const alertCloudFailure = useCloudFailureAlert();
	const { data: agentConfigs } = useHostAgentConfigs({
		machineId: selectedTarget?.machineId ?? null,
		hostUrl: selectedTarget?.hostUrl ?? null,
		// A cloud target has no host to list agents from; it offers the
		// built-in presets instead (SUPER-2127 for custom ones).
		enabled: !isCloudTarget,
	});
	const selectedAgent = isCloudTarget
		? cloudAgentConfig(agentId, isCloudAgentEnabled)
		: agentConfigs?.find((config) => config.presetId === agentId);
	// A preset picked for a laptop may not exist in the sandbox; under Cloud
	// the effective agent is the one that will actually launch.
	const effectiveAgentId = isCloudTarget
		? (selectedAgent?.presetId ?? "claude")
		: agentId;
	const agentIconUri = useAgentIconUri(selectedAgent?.iconId ?? agentId);
	// Until the host's configs answer the preset id stands in for the launch
	// preset, so a send made before they arrive still carries the pick — the
	// two only differ for a config whose executable is not its preset's.
	const launchPresetId = selectedAgent
		? agentLaunchPresetId(selectedAgent)
		: agentId;
	const launch = useAgentLaunchPreferences(launchPresetId, {
		hostUrl: selectedTarget?.hostUrl,
		projectId: isCloudTarget
			? undefined
			: (selectedTarget?.projectId ?? undefined),
		onlyForPick: true,
		agent:
			selectedAgent && "id" in selectedAgent ? selectedAgent.id : undefined,
	});
	const model = launch.launchModel;
	const effort = launch.launchEffort;
	const startMode = useStartMode(launchPresetId);
	const mode = startMode.mode?.id ?? null;
	// One dropdown after the agent, naming the model; the sheet it opens also
	// holds the effort. An agent with only an effort flag names that instead,
	// and one with neither shows nothing.
	const launchOptionLabel = launch.model?.label ?? launch.effort?.label ?? null;
	const launchOptions = [
		...(launchOptionLabel ? [{ id: "launch", label: launchOptionLabel }] : []),
		...(startMode.mode
			? [{ id: "mode", label: startMode.mode.label, muted: true }]
			: []),
	];
	// Null until the branch list resolves. The previous fallback was the literal
	// string "default", which reads as a branch name and is not one.
	const branchLabel =
		isSessionTarget || isCloudTarget
			? null
			: (baseBranch ?? branchData?.defaultBranch ?? null);

	// Only a request made after mount counts: the store keeps the last nonce,
	// and a remount that read it as "positive" would focus without anyone
	// asking. A request made under another screen waits for this one to show:
	// the native composer cannot take focus while the screen is off the stack.
	const focusNonce = useComposerFocusStore((state) => state.focusNonce);
	const seenFocusNonce = useRef(focusNonce);
	const shown = useScreenShown();
	useEffect(() => {
		if (!shown || focusNonce === seenFocusNonce.current) return;
		seenFocusNonce.current = focusNonce;
		composerRef.current?.focus();
	}, [focusNonce, shown]);

	// A send begins with an await (the attachment uploads), so the mutation's own
	// `isPending` does not cover all of it: a second tap would slip through and
	// create a second workspace.
	const { submit, isHolding } = useHeldSend<PromptInputMessage>({
		readiness,
		retry: () =>
			readiness === "projectsFailed"
				? retryTargets()
				: environmentsQuery.refetch(),
		send: (message) => send(message),
	});
	const isSending =
		isHolding ||
		createTerminalWorkspace.isPending ||
		createCloudWorkspace.isPending;

	// A create resets once its workspace is open, where a failure is retried;
	// a cloud create that fails before it opens keeps the draft. The native `clear()` reaches only its own text — the tray is
	// React Native's — so both are cleared here.
	const resetComposer = () => {
		setBaseBranch(null);
		composerRef.current?.clear();
		draft.clear();
	};

	const send = async (held: PromptInputMessage) => {
		const message = {
			...held,
			attachments: await waitForPrepared(HOME_DRAFT_KEY, held.attachments),
		};
		posthog.capture("chat_message_sent", {
			has_attachments: message.attachments.length > 0,
			attachment_count: message.attachments.length,
			message_length: message.text.trim().length,
			draft_restored: initialDraft.length > 0,
			agent: effectiveAgentId,
			model,
			effort,
			destination: isCloudTarget ? "new_cloud_workspace" : "new_workspace",
		});
		if (readiness === "projectsFailed") {
			Alert.alert(
				t({ message: "Could not load projects" }),
				errorCopy(targetsError),
			);
			return;
		}
		if (!selectedTarget) {
			Alert.alert(
				place && !place.isOnline
					? t({ message: "Host is not online" })
					: t({ message: "No project available" }),
			);
			return;
		}
		if (readiness === "environmentsFailed") {
			alertCloudFailure(
				t({ message: "Could not load environments" }),
				environmentsQuery.error,
			);
			return;
		}
		if (selectedTarget.kind === "cloud" && !selectedEnvironment) {
			router.push({
				pathname: "/(authenticated)/settings/environments/new",
				params: { forNewSession: "1" },
			});
			return;
		}
		// Before the create is recorded, so the failed screen's retry replays
		// ids rather than URIs the cleared draft no longer has. Usually
		// instant: the upload started when the file was attached, and the ring
		// on the thumbnail is what shows the rare case where it has not
		// finished.
		let attachmentFileIds: string[];
		try {
			attachmentFileIds = await awaitAttachmentUploads(
				HOME_DRAFT_KEY,
				message.attachments,
			);
		} catch (error) {
			Alert.alert(
				t({ message: "Could not attach files" }),
				errorMessage(error),
			);
			return;
		}
		if (selectedEnvironment && selectedTarget.kind === "cloud") {
			await createCloudWorkspace
				.mutateAsync({
					branch: baseBranch,
					machineSize: cloud.pickedSize,
					environmentId: selectedEnvironment.id,
					agent: effectiveAgentId,
					model,
					effort,
					mode,
					message,
					attachmentFileIds,
					onCreated: resetComposer,
				})
				.catch(() => {});
			return;
		}
		await createTerminalWorkspace
			.mutateAsync({
				target: selectedTarget,
				baseBranch,
				branchLabel,
				agentId,
				agentLabel: selectedAgent?.label ?? "Claude",
				model,
				effort,
				mode,
				message,
				attachmentFileIds,
				onOpened: resetComposer,
			})
			.catch(() => {});
	};

	const headerChips = [
		...(place ? [{ id: "place", label: place.name }] : []),
		...(selectedTarget
			? [
					{
						id: "project",
						label: selectedTarget.projectName,
						avatar: !isSessionTarget,
						iconUri: selectedTarget.projectIconUrl ?? undefined,
					},
				]
			: []),
		...(selectedTarget && isCloudTarget
			? [
					{
						id: "environment",
						label: selectedEnvironment?.name ?? t({ message: "Environment" }),
					},
				]
			: []),
		...(branchLabel ? [{ id: "branch", label: branchLabel, muted: true }] : []),
	];

	const selectedModel = {
		id: effectiveAgentId ?? "claude",
		label: selectedAgent?.label ?? "Claude",
		iconUri: agentIconUri ?? undefined,
	};

	// No KeyboardAvoidingView, no absolute-fill backdrop, no safe-area padding:
	// the native composer owns its own keyboard tracking, dimming and dismissal.
	return (
		<Composer
			ref={composerRef}
			placeholder={
				isCloudTarget && baseBranch
					? t({ message: `From ${baseBranch}: what do you want to do?` })
					: t({ message: "What do you want to do?" })
			}
			initialDraft={initialDraft}
			isSending={isSending}
			onDictationError={(message: string) => Alert.alert(message)}
			attachments={draft.attachments.map((item) => ({
				id: item.id,
				uri: item.uri ?? "",
				kind: item.type === "image" ? ("image" as const) : ("file" as const),
				name: item.name,
				// Dropped the moment the id lands, so a settled tray draws no
				// rings — only what is still in flight is marked.
				progress: item.preparing
					? 0
					: uploads[item.id]?.fileId
						? undefined
						: uploads[item.id]?.progress,
				failed: uploads[item.id]?.error !== undefined,
			}))}
			headerChips={headerChips}
			cloudSettings={
				selectedTarget && isCloudTarget
					? cloudSettingsControl({
							branch: cloud.branch,
							sizeName: cloud.sizeName,
							changed: cloud.changed,
						})
					: undefined
			}
			onCloudSettingsPress={() => {
				void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
				pushSheet({
					pathname: "/(authenticated)/(home)/new-session/cloud-settings",
					params: { projectId: selectedTarget?.projectId ?? "" },
				});
			}}
			selectedModel={selectedModel}
			launchOptions={launchOptions}
			onLaunchOptionPress={(optionId: string) => {
				if (!launchPresetId) return;
				void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
				if (optionId === "mode") {
					pushSheet({
						pathname: "/(authenticated)/(home)/new-session/permissions",
						params: { presetId: launchPresetId },
					});
					return;
				}
				pushSheet({
					pathname: "/(authenticated)/(home)/new-session/model",
					params: {
						presetId: launchPresetId,
						agentLabel: selectedAgent?.label ?? "",
						hostUrl: selectedTarget?.hostUrl ?? "",
						projectId: isCloudTarget ? "" : (selectedTarget?.projectId ?? ""),
						agent:
							(selectedAgent && "id" in selectedAgent
								? selectedAgent.id
								: undefined) ?? launchPresetId,
					},
				});
			}}
			onSubmit={(text) => {
				if (__DEV__) logChatTiming("send", null);
				void submit({ text, attachments: draft.attachments });
			}}
			onDraftChange={draft.setText}
			onRemoveAttachment={(id) => draft.remove(id)}
			onExpandedChange={(expanded) => {
				if (expanded && !wasExpanded.current) {
					posthog.capture("new_session_started", {
						target_kind: selectedTarget?.kind ?? null,
						agent: effectiveAgentId,
					});
				}
				wasExpanded.current = expanded;
			}}
			onPaste={addPasted}
			onAttachmentsPress={() => {
				void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
				const restore = wasExpanded.current;
				openAttachmentsSheet({
					onClosed: () => {
						if (restore) composerRef.current?.focus();
					},
				});
			}}
			onModelPress={() => {
				void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
				pushSheet({
					pathname: "/(authenticated)/(home)/new-session/agent",
					params: { machineId: selectedTarget?.machineId ?? "" },
				});
			}}
			onChipPress={(id) => {
				void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
				if (id === "place") {
					pushSheet({
						pathname: "/(authenticated)/(home)/new-session/place",
						params: { placeId: place?.id ?? "" },
					});
				} else if (id === "project") {
					pushSheet({
						pathname: "/(authenticated)/(home)/new-session/project",
						params: {
							placeId: place?.id ?? "",
							selectedKey: selectedTarget?.key ?? "",
						},
					});
				} else if (id === "environment") {
					pushSheet({
						pathname: "/(authenticated)/(home)/new-session/environment",
						params: { projectId: selectedTarget?.projectId ?? "" },
					});
				} else if (selectedTarget?.projectId) {
					pushSheet({
						pathname: "/(authenticated)/(home)/new-session/branch",
						params: {
							projectId: selectedTarget.projectId,
							machineId: selectedTarget.machineId,
						},
					});
				}
			}}
		/>
	);
}
