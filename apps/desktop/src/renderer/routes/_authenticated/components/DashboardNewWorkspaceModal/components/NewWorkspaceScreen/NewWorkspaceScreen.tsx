import { Trans, useLingui } from "@lingui/react/macro";
import { acpStartModes } from "@superset/chat/core";
import { ComposerDropZone } from "@superset/chat-ui/ComposerDropZone";
import { draftText } from "@superset/chat-ui/PromptInput";
import { errorMessage } from "@superset/i18n/errors";
import {
	findModelLevel,
	getAgentEffortSupport,
	getAgentEfforts,
	getAgentModelSupport,
	getAgentModeSupport,
	modelTraitsOf,
	pickModelVariant,
} from "@superset/shared/agent-models";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import { startableCloudEnvironments } from "@superset/shared/cloud-environments";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { hostLaunchesChatWithEffort } from "@superset/shared/host-version";
import { Button } from "@superset/ui/button";
import { isEnterSubmit } from "@superset/ui/lib/keyboard";
import { toast } from "@superset/ui/sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { HistoryIcon, Settings2Icon } from "lucide-react";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuGitPullRequest } from "react-icons/lu";
import { GitHubStarPill } from "renderer/components/GitHubStarPill";
import { GATED_FEATURES, paywall } from "renderer/components/Paywall";
import { env } from "renderer/env.renderer";
import { useHostProjects } from "renderer/hooks/host-projects/useHostProjects";
import { useHostServiceInfo } from "renderer/hooks/host-service/useHostServiceInfo";
import { resolveHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import { useAcpChatEnabled } from "renderer/hooks/useAcpChatEnabled";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { useAgentChoices } from "renderer/hooks/useAgentChoices";
import { useAgentEffortPreference } from "renderer/hooks/useAgentEffortPreference";
import { useAgentLaunchPreferences } from "renderer/hooks/useAgentLaunchPreferences";
import { useAgentModePreference } from "renderer/hooks/useAgentModePreference";
import { useCloudAgentChoices } from "renderer/hooks/useCloudAgentChoices";
import { useParadevShell } from "renderer/hooks/useParadevShell";
import { useRelayUrl } from "renderer/hooks/useRelayUrl";
import { useSelectedHostProjectIds } from "renderer/hooks/useSelectedHostProjectIds";
import { track } from "renderer/lib/analytics";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { showHostServiceUnavailableToast } from "renderer/lib/host-service-unavailable";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { AgentComposer } from "renderer/routes/_authenticated/components/AgentComposer";
import {
	type AgentSwitcher,
	ModelPicker,
} from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker";
import { ModePicker } from "renderer/routes/_authenticated/components/AgentComposer/components/ModePicker";
import { useGitHubMentionProviders } from "renderer/routes/_authenticated/components/AgentComposer/hooks/useGitHubMentionProviders";
import { draftLinkedContext } from "renderer/routes/_authenticated/components/AgentComposer/utils/linkedContextChips";
import { CreateEnvironmentFlow } from "renderer/routes/_authenticated/components/CreateEnvironmentFlow";
import { EnvironmentPickerPill } from "renderer/routes/_authenticated/components/EnvironmentPickerPill";
import { SetUpEnvironmentButton } from "renderer/routes/_authenticated/components/SetUpEnvironmentButton";
import { useDefaultCloudAgent } from "renderer/routes/_authenticated/hooks/useDefaultCloudAgent";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	ENVIRONMENT_SETUP_PROMPT,
	environmentSetupAgentPrompt,
	withEnvironmentSetupSkill,
} from "renderer/routes/_authenticated/utils/environmentSetupPrompt";
import { resolveCloudChoices } from "renderer/routes/_authenticated/utils/resolveCloudChoices";
import { useNewWorkspacePageEnabled } from "renderer/stores/new-workspace-page";
import { useNewWorkspacePromptContext } from "renderer/stores/new-workspace-prompt-context";
import {
	environmentBranchKey,
	NO_PROJECT_KEY,
	useWorkspaceCreateDefaultsStore,
} from "renderer/stores/workspace-create-defaults";
import { useDashboardNewWorkspaceDraft } from "../../DashboardNewWorkspaceDraftContext";
import { resolveRemoteHostPresence } from "../../utils/resolveRemoteHostPresence";
import { DevicePicker } from "../DashboardNewWorkspaceForm/components/DevicePicker";
import { useWorkspaceHostOptions } from "../DashboardNewWorkspaceForm/components/DevicePicker/hooks/useWorkspaceHostOptions";
import { CheckoutPickerPill } from "../DashboardNewWorkspaceForm/PromptGroup/components/CheckoutPickerPill";
import { CompareBaseBranchPicker } from "../DashboardNewWorkspaceForm/PromptGroup/components/CompareBaseBranchPicker";
import { ProjectPickerPill } from "../DashboardNewWorkspaceForm/PromptGroup/components/ProjectPickerPill";
import { PromptHistoryCommand } from "../DashboardNewWorkspaceForm/PromptGroup/components/PromptHistoryCommand";
import { useBranchPickerController } from "../DashboardNewWorkspaceForm/PromptGroup/hooks/useBranchPickerController";
import { useSubmitWorkspace } from "../DashboardNewWorkspaceForm/PromptGroup/hooks/useSubmitWorkspace";
import {
	CLOUD_UPLOAD_TARGET,
	useUploadAttachments,
} from "../DashboardNewWorkspaceForm/PromptGroup/hooks/useUploadAttachments";
import {
	AGENT_STORAGE_KEY,
	EFFORT_STORAGE_KEY,
	MODE_STORAGE_KEY,
	MODEL_STORAGE_KEY,
	type WorkspaceCreateAgent,
} from "../DashboardNewWorkspaceForm/PromptGroup/types";
import { CloudOnboardingModal } from "./components/CloudOnboardingModal";
import { CloudSetupHint } from "./components/CloudSetupHint";
import { SamplePrompts } from "./components/SamplePrompts";
import { PROMPT_PLACEHOLDERS } from "./components/SamplePrompts/constants";
import { SupersetIcon } from "./components/SupersetIcon";
import { useBaseBranchReset } from "./hooks/useBaseBranchReset";
import { useCloudOnboardingGate } from "./hooks/useCloudOnboardingGate";
import { useConsumeHostIntent } from "./hooks/useConsumeHostIntent";
import { useCreateProjectEnvironment } from "./hooks/useCreateProjectEnvironment";
import { useGitHubRepositoryProjects } from "./hooks/useGitHubRepositoryProjects";
import { useLaunchModels } from "./hooks/useLaunchModels";
import { useLinkedIssueNaming } from "./hooks/useLinkedIssueNaming";
import { useSamplePromptSelection } from "./hooks/useSamplePromptSelection";
import { useWorkspaceSettingMentionProviders } from "./hooks/useWorkspaceSettingMentionProviders";
import {
	AGENT_DEFAULT_OPTION_ID,
	isLaunchTraitOption,
	LAUNCH_EFFORT_OPTION_ID,
	LAUNCH_MODEL_OPTION_ID,
	launchConfigOptions,
	launchOptionValue,
} from "./utils/launchConfigOptions";
import { launchPresetIdOf } from "./utils/launchPresetIdOf";
import {
	type PendingEnvironmentSetup,
	planEnvironmentSetup,
} from "./utils/planEnvironmentSetup";
import { resolveLaunchFolderId } from "./utils/resolveLaunchFolderId";
import { resolveLaunchHost } from "./utils/resolveLaunchHost";
import {
	type LaunchProjectPick,
	resolveLaunchProject,
	toLaunchProject,
} from "./utils/resolveLaunchProject";

const NO_HIDDEN_MODES: ReadonlySet<string> = new Set();

const SAMPLE_PROMPT_COUNT = 3;

interface NewWorkspaceScreenProps {
	isOpen: boolean;
	preSelectedProjectId: string | null;
	/** Open with "No project" (session) preselected. */
	preSelectedSession?: boolean;
	/** Open targeting this host instead of the remembered one. */
	preSelectedHostId?: string | null;
	/** Sidebar group the new workspace is filed in. */
	preSelectedFolderId?: string | null;
}

/**
 * The workspace-creation surface: heading, sample prompts, and a minimal
 * composer, filling the window rather than a dialog.
 */
export function NewWorkspaceScreen({
	isOpen,
	preSelectedProjectId,
	preSelectedSession = false,
	preSelectedHostId = null,
	preSelectedFolderId = null,
}: NewWorkspaceScreenProps) {
	const { t } = useLingui();
	const isParadevShell = useParadevShell();
	const isNewPage = useNewWorkspacePageEnabled();
	const navigate = useNavigate();
	const [promptSeed, setPromptSeed] = useState(0);
	const {
		closeModal,
		closeAndResetDraft,
		draft,
		updateDraft,
		selectProject,
		selectSession,
		resetKey,
	} = useDashboardNewWorkspaceDraft();
	const hostService = useLocalHostService();
	const { activeHostUrl, machineId } = hostService;
	const relayUrl = useRelayUrl();
	const activeOrganizationId = useActiveOrganizationId();

	const setLastProjectId = useWorkspaceCreateDefaultsStore(
		(state) => state.setLastProjectId,
	);
	const lastHostId = useWorkspaceCreateDefaultsStore(
		(state) => state.lastHostId,
	);
	const setLastHostId = useWorkspaceCreateDefaultsStore(
		(state) => state.setLastHostId,
	);
	const hostId = resolveLaunchHost({
		intentHostId: preSelectedHostId,
		savedHostId: lastHostId,
		machineId,
	});
	const clearHostIntent = useCallback(() => {
		void navigate({
			to: "/new-workspace",
			search: (prev) => ({ ...prev, host: undefined }),
			replace: true,
		});
	}, [navigate]);
	useConsumeHostIntent({
		isOpen,
		intentHostId: preSelectedHostId,
		saveHost: setLastHostId,
		clearIntent: clearHostIntent,
	});
	const isCloudHost = hostId === CLOUD_HOST_ID;
	const cloudEnabled = useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES);
	const setLastProjectChoice = useWorkspaceCreateDefaultsStore(
		(state) => state.setLastProjectChoice,
	);
	const setCheckoutDefault = useWorkspaceCreateDefaultsStore(
		(state) => state.setCheckout,
	);
	const cloudChoices = useWorkspaceCreateDefaultsStore(
		(state) => state.cloudChoices,
	);
	const setCloudChoice = useWorkspaceCreateDefaultsStore(
		(state) => state.setCloudChoice,
	);
	const samplePromptsDismissed = useWorkspaceCreateDefaultsStore(
		(state) => state.samplePromptsDismissed,
	);
	const setSamplePromptsDismissed = useWorkspaceCreateDefaultsStore(
		(state) => state.setSamplePromptsDismissed,
	);

	useEffect(() => {
		if (!isOpen) return;
		track("new_workspace_screen_shown");
	}, [isOpen]);

	// Main-area drop zone. dragover fires continuously while a
	// drag is over it, so a short timeout self-heals every missed-event
	// case (Esc-cancelled drags, drops outside the window) that an enter/leave
	// counter gets permanently stuck on.
	// ── Projects ─────────────────────────────────────────────────────
	const { projects: hostProjects, isReady: areProjectsReady } =
		useHostProjects();
	const setUpProjectIds = useSelectedHostProjectIds(hostId);
	const projects = useMemo(
		() =>
			hostProjects
				.filter((project) => Boolean(project.projectKey))
				.map((project) => ({
					id: project.projectKey,
					name: project.name,
					githubOwner: project.repoOwner,
					githubRepoName: project.repoName,
					iconUrl: project.repoOwner
						? `https://github.com/${project.repoOwner}.png?size=64`
						: null,
					needsSetup:
						setUpProjectIds === null
							? null
							: !setUpProjectIds.has(project.projectKey),
				})),
		[hostProjects, setUpProjectIds],
	);

	// On the cloud the GitHub App's repositories join the picker as stand-in
	// projects; a device's projects are its checkouts.
	const github = useGitHubRepositoryProjects({
		organizationId: activeOrganizationId,
		enabled: isCloudHost && !!activeOrganizationId,
		projects,
	});
	// The cloud starts from a GitHub repository, so a project without one
	// can't be picked there.
	const cloudHostProjects = useMemo(
		() =>
			projects
				.filter((project) => project.githubOwner && project.githubRepoName)
				.map((project) => ({ ...project, needsSetup: null })),
		[projects],
	);
	const cloudProjects = useMemo(
		() => [...cloudHostProjects, ...github.repositories],
		[cloudHostProjects, github.repositories],
	);
	const selectableProjects = isCloudHost ? cloudProjects : projects;

	const lastProjectChoice = useWorkspaceCreateDefaultsStore(
		(state) =>
			state.lastProjectChoice[isCloudHost ? "cloud" : "device"] ?? null,
	);

	const appliedIntentRef = useRef<string | null>(null);
	useEffect(() => {
		if (!isOpen) return;
		const intent = preSelectedSession
			? "session"
			: preSelectedProjectId
				? `project:${preSelectedProjectId}`
				: null;
		if (!intent) {
			appliedIntentRef.current = null;
			return;
		}
		if (intent === appliedIntentRef.current) return;
		appliedIntentRef.current = intent;
		if (preSelectedSession) selectSession();
		else if (
			preSelectedProjectId &&
			draft.selectedProjectId !== preSelectedProjectId
		)
			selectProject(preSelectedProjectId);
	}, [
		isOpen,
		preSelectedProjectId,
		preSelectedSession,
		draft.selectedProjectId,
		selectProject,
		selectSession,
	]);

	const resolvedProject = useMemo(() => {
		const pick: LaunchProjectPick = draft.isSession
			? { kind: "session" }
			: draft.selectedProjectId
				? {
						kind: "project",
						projectId: draft.selectedProjectId,
						repository: draft.selectedProjectRepository,
					}
				: { kind: "none" };
		return resolveLaunchProject({
			pick,
			projects: selectableProjects.map(toLaunchProject),
			knownProjects: [...projects, ...github.repositories].map(toLaunchProject),
			isReady: areProjectsReady && (!isCloudHost || !github.isLoading),
			lastChoice: lastProjectChoice,
		});
	}, [
		draft.isSession,
		draft.selectedProjectId,
		draft.selectedProjectRepository,
		selectableProjects,
		projects,
		github.repositories,
		areProjectsReady,
		isCloudHost,
		github.isLoading,
		lastProjectChoice,
	]);
	const isSession = resolvedProject.isSession;
	const isProjectPending = resolvedProject.isPending;

	// One suggestion per open. resetKey only bumps on resetDraft, so ordinary
	// modal reopens roll their own counter; the tiptap Placeholder extension
	// freezes its text at editor mount, so the roll also rides the editor key.
	const [placeholderRoll, setPlaceholderRoll] = useState(0);
	const wasOpenRef = useRef(isOpen);
	useEffect(() => {
		if (isOpen && !wasOpenRef.current) {
			setPlaceholderRoll((roll) => roll + 1);
		}
		wasOpenRef.current = isOpen;
	}, [isOpen]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: re-roll per draft reset and per open
	const promptPlaceholder = useMemo(() => {
		const descriptor =
			PROMPT_PLACEHOLDERS[
				Math.floor(Math.random() * PROMPT_PLACEHOLDERS.length)
			];
		return descriptor
			? t(descriptor)
			: t({
					message: "What do you want to do?",
				});
	}, [resetKey, placeholderRoll, t]);

	const projectId = resolvedProject.projectId;
	const selectedProject = selectableProjects.find(
		(project) => project.id === projectId,
	);
	const needsSetup = !isCloudHost && selectedProject?.needsSetup === true;

	// ── Cloud environment ────────────────────────────────────────────
	const environmentsQuery = cloudTrpc.environment.list.useQuery(
		{ organizationId: activeOrganizationId ?? "" },
		{ enabled: isCloudHost && !!activeOrganizationId },
	);
	const projectRepositoryFullName =
		selectedProject?.githubOwner && selectedProject.githubRepoName
			? `${selectedProject.githubOwner}/${selectedProject.githubRepoName}`
			: null;
	const cloudProjectId = isSession ? null : projectId;
	const cloudChoiceKey = cloudProjectId ?? NO_PROJECT_KEY;
	const cloudSelection = useMemo(
		() =>
			resolveCloudChoices({
				environments: startableCloudEnvironments(environmentsQuery.data ?? []),
				projectId: cloudProjectId,
				repositoryFullName: projectRepositoryFullName,
				choices: cloudChoices,
			}),
		[
			environmentsQuery.data,
			cloudProjectId,
			projectRepositoryFullName,
			cloudChoices,
		],
	);
	const resolvedEnvironment = cloudSelection.environment ?? undefined;
	const cloudNotOnPlan = environmentsQuery.error?.data?.code === "FORBIDDEN";
	const onboarding = useCloudOnboardingGate({
		enabled:
			isCloudHost &&
			cloudEnabled !== false &&
			!cloudNotOnPlan &&
			!!activeOrganizationId,
		organizationId: activeOrganizationId,
		hasEnvironment: environmentsQuery.isSuccess
			? environmentsQuery.data.length > 0
			: undefined,
	});
	const [sendAfterOnboarding, setSendAfterOnboarding] = useState(false);
	const [heldSend, setHeldSend] = useState<{
		fromOnboarding: boolean;
		prompt: string;
	} | null>(null);
	const isCloudTargetLoading =
		environmentsQuery.isLoading || github.isLoading || !areProjectsReady;
	const [isCreatingEnvironment, setIsCreatingEnvironment] = useState(false);
	const [dialogSendsDraft, setDialogSendsDraft] = useState(false);
	const [pendingSetup, setPendingSetup] =
		useState<PendingEnvironmentSetup | null>(null);
	const needsEnvironment =
		isCloudHost &&
		cloudEnabled !== false &&
		environmentsQuery.isSuccess &&
		!isCloudTargetLoading &&
		!resolvedEnvironment;
	const projectRepository = projectRepositoryFullName
		? github.repositoriesByFullName.get(projectRepositoryFullName.toLowerCase())
		: undefined;
	const { createEnvironment, isCreating: isCreatingProjectEnvironment } =
		useCreateProjectEnvironment(activeOrganizationId);
	const setupPlan = isCloudHost
		? planEnvironmentSetup({
				pending: pendingSetup,
				choiceKey: cloudChoiceKey,
				selectedEnvironmentId: resolvedEnvironment?.id ?? null,
				needsEnvironment,
				repository: projectRepository,
			})
		: null;
	const defaultCloudAgent = useDefaultCloudAgent({ enabled: isCloudHost });
	const cloudRepository = useMemo(() => {
		if (!isCloudHost) return null;
		const primary = resolvedEnvironment?.repositories?.[0];
		return primary
			? {
					owner: primary.owner,
					name: primary.name,
					defaultBranch: primary.defaultBranch,
				}
			: null;
	}, [isCloudHost, resolvedEnvironment]);
	const isPromptEmpty = !draftText(draft.promptDraft).trim();
	// The markdown editor is uncontrolled after mount, so programmatic prompt
	// insertion bumps promptSeed to remount it with the new content.
	const applyPrompt = useCallback(
		(prompt: string) => {
			updateDraft({ promptDraft: [{ type: "text", text: prompt }] });
			setPromptSeed((seed) => seed + 1);
		},
		[updateDraft],
	);
	const { issues: linkedIssues, pr: linkedPR } = useMemo(
		() => draftLinkedContext(draft.promptDraft),
		[draft.promptDraft],
	);
	useLinkedIssueNaming(linkedIssues);

	const branchDefaultKey = isCloudHost
		? resolvedEnvironment
			? environmentBranchKey(resolvedEnvironment.id)
			: null
		: projectId;
	useBaseBranchReset({ branchDefaultKey, hostId, updateDraft });
	const setBaseBranchDefault = useWorkspaceCreateDefaultsStore(
		(state) => state.setBaseBranchDefault,
	);
	const clearBaseBranchDefault = useWorkspaceCreateDefaultsStore(
		(state) => state.clearBaseBranchDefault,
	);

	// ── Agent / model / effort ───────────────────────────────────────
	const launchHostUrl = useMemo(() => {
		if (!hostId || !activeOrganizationId) return null;
		return (
			resolveHostUrl({
				hostId,
				machineId,
				activeHostUrl,
				organizationId: activeOrganizationId,
				relayUrl,
			}) ?? null
		);
	}, [hostId, machineId, activeHostUrl, activeOrganizationId, relayUrl]);
	const launchHostInfo = useHostServiceInfo(isCloudHost ? null : launchHostUrl);
	const githubProviders = useGitHubMentionProviders(
		useMemo(
			() =>
				projectId && launchHostUrl
					? { projectId, hostUrl: launchHostUrl }
					: null,
			[projectId, launchHostUrl],
		),
	);

	const handleSelectHostId = useCallback(
		(next: string | null) => setLastHostId(next),
		[setLastHostId],
	);
	const handleSelectProject = useCallback(
		(selectedProjectId: string | null) => {
			const target = isCloudHost ? "cloud" : "device";
			if (selectedProjectId === null) {
				setLastProjectChoice(target, { kind: "none" });
				selectSession();
				return;
			}
			setLastProjectChoice(target, {
				kind: "project",
				projectId: selectedProjectId,
			});
			// A stand-in id means nothing to a device; keep the
			// device's last project for next time.
			if (projects.some((project) => project.id === selectedProjectId))
				setLastProjectId(selectedProjectId);
			const picked = selectableProjects.find(
				(project) => project.id === selectedProjectId,
			);
			selectProject(
				selectedProjectId,
				picked && toLaunchProject(picked).repository,
			);
		},
		[
			isCloudHost,
			selectableProjects,
			setLastProjectChoice,
			selectSession,
			projects,
			setLastProjectId,
			selectProject,
		],
	);
	const handleSelectEnvironment = useCallback(
		(environmentId: string) =>
			setCloudChoice(cloudChoiceKey, { environmentId }),
		[setCloudChoice, cloudChoiceKey],
	);
	const cloudSettings = useMemo(
		() =>
			isCloudHost
				? {
						environments: [...cloudSelection.linked, ...cloudSelection.other],
						onSelectEnvironment: handleSelectEnvironment,
					}
				: null,
		[isCloudHost, cloudSelection, handleSelectEnvironment],
	);
	const settingProviders = useWorkspaceSettingMentionProviders({
		projects: selectableProjects,
		onSelectProject: handleSelectProject,
		onSelectHostId: handleSelectHostId,
		cloud: cloudSettings,
	});
	const mentionProviders = useMemo(
		() => [...githubProviders, ...settingProviders],
		[githubProviders, settingProviders],
	);

	// One signal drives both the prompt tier and the dismiss affordance: has
	// this person shipped anything yet. Every workspace is something they
	// created — nothing seeds one for them.
	const { workspaces: hostWorkspaces } = useHostWorkspaces();
	const hasRealWorkspace = hostWorkspaces.length > 0;

	const samplePromptTier = hasRealWorkspace ? "returning" : "first-run";
	const { prompts: samplePrompts, isPending: samplePromptsPending } =
		useSamplePromptSelection(
			samplePromptTier,
			launchHostUrl,
			projectId,
			SAMPLE_PROMPT_COUNT,
		);

	const handleDismissSamplePrompts = useCallback(() => {
		track("new_workspace_sample_prompts_dismissed");
		setSamplePromptsDismissed(true);
	}, [setSamplePromptsDismissed]);

	const { agents: hostAgents, isFetched: hostAgentsFetched } =
		useAgentChoices(launchHostUrl);
	const cloudAgents = useCloudAgentChoices();
	// Under Cloud the built-in presets stand in for a host's agent list.
	const agentConfigs = useMemo(
		() =>
			(isCloudHost ? cloudAgents : hostAgents).filter(
				(agent) => launchPresetIdOf(agent) !== "mastracode",
			),
		[isCloudHost, cloudAgents, hostAgents],
	);
	const agentsFetched = isCloudHost || hostAgentsFetched;
	const selectableAgentIds = useMemo(
		() => agentConfigs.map((agent) => agent.id),
		[agentConfigs],
	);
	const defaultAgent =
		(isCloudHost ? defaultCloudAgent : selectableAgentIds[0]) ?? "none";
	const [pickedUnderCloud, setPickedUnderCloud] = useState(false);
	const { selectedAgent: preferredAgent, setSelectedAgent } =
		useAgentLaunchPreferences<WorkspaceCreateAgent>({
			agentStorageKey: AGENT_STORAGE_KEY,
			defaultAgent,
			fallbackAgent: defaultAgent,
			validAgents: selectableAgentIds,
			agentsReady: agentsFetched,
		});
	const selectedAgent =
		isCloudHost && !pickedUnderCloud ? defaultAgent : preferredAgent;

	const selectedPresetId = useMemo(() => {
		const agent = agentConfigs.find(
			(candidate) => candidate.id === selectedAgent,
		);
		return agent ? launchPresetIdOf(agent) : null;
	}, [agentConfigs, selectedAgent]);
	const acpChatEnabled = useAcpChatEnabled();
	const {
		catalogs,
		catalogEfforts,
		defaultEffortLabel,
		modelSupport,
		selectedModel,
		setSelectedModel,
		modelForLaunch,
	} = useLaunchModels({
		agents: agentConfigs,
		selectedAgent,
		selectedPresetId,
		hostUrl: launchHostUrl,
		projectId: isCloudHost ? undefined : (projectId ?? undefined),
		storageKey: MODEL_STORAGE_KEY,
	});

	const effortSupport = selectedPresetId
		? getAgentEffortSupport(selectedPresetId)
		: undefined;
	const { selectedEffort, setSelectedEffort } = useAgentEffortPreference(
		EFFORT_STORAGE_KEY,
		effortSupport || catalogEfforts?.length ? selectedPresetId : null,
		catalogEfforts?.map((effort) => effort.id),
	);
	const catalogModels = catalogs[selectedAgent]?.models;
	useEffect(() => {
		if (!selectedModel || !catalogModels) return;
		const level = findModelLevel(catalogModels, selectedModel);
		if (!level) return;
		setSelectedModel(level.model.id);
		setSelectedEffort(level.effort.id);
	}, [catalogModels, selectedModel, setSelectedModel, setSelectedEffort]);
	// Codex's top effort is missing on its Luna models and cursor-agent
	// has a ladder for only some models, so the offered list follows the model
	// picker and the control disappears when there is nothing to offer. A
	// remembered effort the current model rejects stays stored but shows (and
	// launches) as the agent default.
	const effortOptions = useMemo(
		() =>
			catalogEfforts?.length
				? catalogEfforts
				: selectedPresetId &&
						(!selectedModel ||
							getAgentModelSupport(selectedPresetId)?.models.some(
								(entry) => entry.id === selectedModel,
							))
					? getAgentEfforts(selectedPresetId, selectedModel ?? undefined)
					: [],
		[catalogEfforts, selectedPresetId, selectedModel],
	);
	const launchedEffort = effortOptions.find(
		(option) => option.id === selectedEffort,
	);
	const launchedEffortModel =
		launchedEffort && "model" in launchedEffort
			? launchedEffort.model
			: undefined;
	const effortForLaunch =
		launchedEffort && !launchedEffortModel ? launchedEffort.id : null;
	const modeSupport = selectedPresetId
		? getAgentModeSupport(selectedPresetId)
		: undefined;
	const startModes = acpChatEnabled
		? acpStartModes(selectedPresetId)
		: undefined;
	const pickerModes = useMemo(
		() =>
			startModes?.modes ??
			(modeSupport
				? [
						{
							id: AGENT_DEFAULT_OPTION_ID,
							label: t({ message: "Direct mode" }),
						},
						...modeSupport.modes.map((entry) => ({ ...entry })),
					]
				: undefined),
		[startModes, modeSupport, t],
	);
	const validModeIds = useMemo(
		() => (startModes ?? modeSupport)?.modes.map((mode) => mode.id),
		[startModes, modeSupport],
	);
	const { selectedMode, setSelectedMode } = useAgentModePreference(
		MODE_STORAGE_KEY,
		pickerModes ? selectedPresetId : null,
		validModeIds,
	);
	const modeForLaunch = pickerModes ? selectedMode : null;
	const launchOptions = useMemo(
		() =>
			launchConfigOptions({
				modelSupport,
				selectedModel,
				efforts: effortOptions,
				selectedEffort,
				defaultEffortLabel: selectedModel ? undefined : defaultEffortLabel,
				labels: {
					model: t({ message: "Model" }),
					defaultModel: t({ message: "Default" }),
					effort: t({ message: "Effort" }),
					defaultEffort: t({ message: "Default" }),
					traits: {
						fast: t({ message: "Fast" }),
						thinking: t({ message: "Thinking" }),
					},
					on: t({ message: "On" }),
					off: t({ message: "Off" }),
				},
			}),
		[
			effortOptions,
			modelSupport,
			selectedEffort,
			selectedModel,
			defaultEffortLabel,
			t,
		],
	);
	const [modelPickerOpen, setModelPickerOpen] = useState(false);
	const launchModels = modelSupport?.models;
	const selectLaunchOption = useCallback(
		(configId: string, value: string) => {
			const picked = launchOptionValue(value);
			const models = launchModels ?? [];
			if (configId === LAUNCH_MODEL_OPTION_ID) {
				setSelectedModel(
					picked && selectedModel
						? pickModelVariant(
								models,
								picked,
								{},
								modelTraitsOf(models, selectedModel),
							)
						: picked,
				);
			} else if (configId === LAUNCH_EFFORT_OPTION_ID) {
				setSelectedEffort(picked);
			} else if (isLaunchTraitOption(configId) && selectedModel) {
				setSelectedModel(
					pickModelVariant(models, selectedModel, {
						[configId]: value === "on",
					}),
				);
			}
		},
		[launchModels, selectedModel, setSelectedEffort, setSelectedModel],
	);
	const pendingSwitchModel = useRef<{
		agent: WorkspaceCreateAgent;
		model: string | null;
	} | null>(null);
	useEffect(() => {
		const pending = pendingSwitchModel.current;
		if (!pending || pending.agent !== selectedAgent) return;
		pendingSwitchModel.current = null;
		setSelectedModel(pending.model);
	}, [selectedAgent, setSelectedModel]);
	const agentSwitcher = useMemo<AgentSwitcher | undefined>(() => {
		if (selectedAgent === "none") return undefined;
		return {
			currentPresetId: selectedAgent,
			defaultOptionId: AGENT_DEFAULT_OPTION_ID,
			agents: agentConfigs.map((agent) => ({
				presetId: agent.id,
				iconId: agent.iconId ?? agent.presetId,
				label: agent.label,
				loading: catalogs[agent.id]?.loading,
				onLoad: catalogs[agent.id]?.load,
				catalogKey: catalogs[agent.id]?.key,
				defaultModelLabel: catalogs[agent.id]?.defaultModel?.label,
				models: (
					catalogs[agent.id]?.models ??
					getAgentModelSupport(launchPresetIdOf(agent))?.models ??
					[]
				).map((entry) => ({ ...entry })),
			})),
			onSwitch: (agentId, model) => {
				pendingSwitchModel.current = {
					agent: agentId,
					model: model?.id ?? null,
				};
				setSelectedAgent(agentId);
				if (isCloudHost) setPickedUnderCloud(true);
			},
		};
	}, [selectedAgent, setSelectedAgent, agentConfigs, catalogs, isCloudHost]);

	const { otherHosts, hostsSettled } = useWorkspaceHostOptions();
	const selectedRemoteHostPresence = useMemo(
		() =>
			resolveRemoteHostPresence({
				selectedHostId: hostId,
				localHostId: machineId,
				hosts: otherHosts,
				hostsSettled,
			}),
		[hostId, machineId, otherHosts, hostsSettled],
	);

	// ── Base branch ──────────────────────────────────────────────────
	const { pickerProps } = useBranchPickerController({
		projectId,
		hostId,
		remoteHostPresence: selectedRemoteHostPresence,
		cloudRepository,
		baseBranch: draft.baseBranch,
		typedWorkspaceName: draft.workspaceName,
		onBaseBranchChange: (branch, source) => {
			if (branchDefaultKey) {
				if (branch && source) {
					setBaseBranchDefault(branchDefaultKey, branch, source);
				} else {
					clearBaseBranchDefault(branchDefaultKey);
				}
			}
			updateDraft({ baseBranch: branch, baseBranchSource: source });
		},
		closeModal,
	});

	// ── Submit ───────────────────────────────────────────────────────
	// A cloud workspace has no host to upload to, so its attachments go to
	// cloud storage and the sandbox pulls them once it is up.
	const uploadTarget = isCloudHost ? CLOUD_UPLOAD_TARGET : launchHostUrl;
	const uploadAttachments = useUploadAttachments({
		files: draft.promptAttachments,
		hostUrl: uploadTarget,
	});
	const promptContext = useNewWorkspacePromptContext({
		projectId,
		hostId,
		linkedPR,
		linkedIssues,
	});
	const { submitWorkspace: createWorkspace, isCreating } = useSubmitWorkspace(
		projectId,
		selectedAgent,
		selectedPresetId,
		launchedEffortModel ?? modelForLaunch,
		effortForLaunch,
		modeForLaunch,
		uploadAttachments,
		promptContext,
		resolvedEnvironment?.id ?? null,
		hostId,
		isSession,
		hostLaunchesChatWithEffort(launchHostInfo.data?.version),
		resolveLaunchFolderId({
			folderId: preSelectedFolderId,
			projectId,
			isSession,
			cloud: isCloudHost
				? { repository: cloudRepository, projects: cloudProjects }
				: null,
		}),
	);

	const submitBlocker = useMemo<string | null>(() => {
		// A cloud workspace is provisioned by the API from its environment: no
		// host readiness to wait on, and the project only narrows the list.
		if (isCloudHost) {
			if (isCloudTargetLoading) return t({ message: "Loading environments…" });
			if (environmentsQuery.isError)
				return t({ message: "Could not load environments" });
			return null;
		}
		if (isProjectPending || (!selectedProject && !isSession))
			return t({
				message: "Select a project",
			});
		if (!hostId)
			return t({
				message: "No active host",
			});
		if (selectedRemoteHostPresence !== null) {
			if (selectedRemoteHostPresence !== "online")
				return t({
					message: "Host is offline",
				});
		} else if (!activeHostUrl) {
			return t({
				message: "Host service is not running",
			});
		}
		return null;
	}, [
		isCloudHost,
		isProjectPending,
		selectedProject,
		isSession,
		hostId,
		activeHostUrl,
		selectedRemoteHostPresence,
		isCloudTargetLoading,
		environmentsQuery.isError,
		t,
	]);

	const handleGoToSetup = useCallback(() => {
		if (!selectedProject?.id) return;
		const targetProjectId = selectedProject.id;
		closeModal();
		void navigate({
			to: "/settings/projects/$projectId",
			params: { projectId: targetProjectId },
			search: { hostId: hostId ?? undefined },
		});
	}, [closeModal, hostId, navigate, selectedProject?.id]);

	// AI naming (title + branch) follows the project's naming instructions;
	// this is the jump from "where do these names come from?" to the setting.
	const handleGoToNamingInstructions = useCallback(() => {
		if (!selectedProject?.id) return;
		const targetProjectId = selectedProject.id;
		closeModal();
		void navigate({
			to: "/settings/projects/$projectId",
			params: { projectId: targetProjectId },
			search: {
				hostId: hostId ?? undefined,
				focus: "naming-instructions",
			},
		});
	}, [closeModal, hostId, navigate, selectedProject?.id]);

	const setupInFlightRef = useRef(false);
	const runEnvironmentSetup = useCallback(
		async ({
			cloudPrompt,
			ignoreDraft,
			fromOnboarding = false,
		}: {
			cloudPrompt: (typed: string, environmentUrl: string) => string;
			ignoreDraft: boolean;
			fromOnboarding?: boolean;
		}) => {
			if (!setupPlan || setupInFlightRef.current) return;
			if (setupPlan.kind === "dialog") {
				setDialogSendsDraft(!ignoreDraft);
				setIsCreatingEnvironment(true);
				return;
			}
			const agent =
				selectedAgent !== "none" ? selectedAgent : defaultCloudAgent;
			if (!agent) {
				toast.error(
					t({ message: "No agent is available to set up the environment" }),
				);
				return;
			}
			setupInFlightRef.current = true;
			try {
				let environmentId: string | null =
					setupPlan.kind === "reuse" ? setupPlan.environmentId : null;
				if (setupPlan.kind === "create") {
					environmentId = await createEnvironment({
						repository: setupPlan.repository,
						projectId: cloudProjectId,
					});
					if (!environmentId) return;
					setCloudChoice(cloudChoiceKey, { environmentId });
					setPendingSetup({ choiceKey: cloudChoiceKey, environmentId });
				}
				if (!environmentId) return;
				const environmentUrl = new URL(
					`/environments/${environmentId}`,
					env.NEXT_PUBLIC_WEB_URL,
				).toString();
				const started = await createWorkspace({
					cloudEnvironmentId: environmentId,
					cloudPrompt: (typed) => cloudPrompt(typed, environmentUrl),
					cloudAgent: agent,
					ignoreDraft,
					fromOnboarding,
				});
				if (started) setPendingSetup(null);
			} catch (error) {
				toast.error(
					errorMessage(error, t({ message: "Could not create environment" })),
					isCloudUsageRefusal(error)
						? {
								action: {
									label: t({ message: "Open billing" }),
									onClick: () => {
										closeModal();
										void navigate({ to: "/settings/billing" });
									},
								},
							}
						: undefined,
				);
			} finally {
				setupInFlightRef.current = false;
			}
		},
		[
			setupPlan,
			selectedAgent,
			defaultCloudAgent,
			createEnvironment,
			cloudProjectId,
			setCloudChoice,
			cloudChoiceKey,
			createWorkspace,
			closeModal,
			navigate,
			t,
		],
	);

	const isStarting = isCreating || isCreatingProjectEnvironment;
	const handleSubmit = useCallback(
		({ fromOnboarding = false } = {}) => {
			if (isStarting) return;
			if (needsSetup) {
				handleGoToSetup();
				return;
			}
			if (isCloudHost) {
				if (cloudEnabled === false || cloudNotOnPlan) {
					paywall(GATED_FEATURES.CLOUD_WORKSPACES);
					return;
				}
				const next =
					isCloudTargetLoading || onboarding.isWaiting(selectedAgent)
						? "wait"
						: onboarding.check(selectedAgent);
				if (next === "wait") {
					if (!heldSend) {
						toast(
							t({
								message:
									"Checking your cloud setup… Your prompt is sent when it is done.",
							}),
						);
					}
					setHeldSend({
						fromOnboarding,
						prompt: draftText(draft.promptDraft),
					});
					return;
				}
				if (next === "stop") return;
			}
			if (submitBlocker) {
				if (hostId === machineId && !activeHostUrl) {
					showHostServiceUnavailableToast(hostService, {
						action: "createWorkspace",
					});
				} else {
					toast.error(submitBlocker);
				}
				return;
			}
			if (setupPlan) {
				void runEnvironmentSetup({
					cloudPrompt: withEnvironmentSetupSkill,
					ignoreDraft: false,
					fromOnboarding,
				});
				return;
			}
			void createWorkspace({ fromOnboarding });
		},
		[
			activeHostUrl,
			isCloudHost,
			cloudEnabled,
			cloudNotOnPlan,
			onboarding.check,
			onboarding.isWaiting,
			heldSend,
			draft.promptDraft,
			isCloudTargetLoading,
			createWorkspace,
			isStarting,
			setupPlan,
			runEnvironmentSetup,
			hostId,
			handleGoToSetup,
			hostService,
			machineId,
			needsSetup,
			selectedAgent,
			submitBlocker,
			t,
		],
	);

	useEffect(() => {
		if (!sendAfterOnboarding || isCloudTargetLoading) return;
		setSendAfterOnboarding(false);
		handleSubmit({ fromOnboarding: true });
	}, [sendAfterOnboarding, isCloudTargetLoading, handleSubmit]);

	useEffect(() => {
		if (!heldSend) return;
		if (!isCloudHost) {
			setHeldSend(null);
			return;
		}
		if (draftText(draft.promptDraft) !== heldSend.prompt) {
			setHeldSend(null);
			toast(
				t({
					message:
						"You changed the prompt, so it was not sent. Press send again.",
				}),
			);
			return;
		}
		if (isCloudTargetLoading || onboarding.isWaiting(selectedAgent)) return;
		setHeldSend(null);
		handleSubmit({ fromOnboarding: heldSend.fromOnboarding });
	}, [
		heldSend,
		draft.promptDraft,
		t,
		isCloudHost,
		isCloudTargetLoading,
		onboarding.isWaiting,
		selectedAgent,
		handleSubmit,
	]);

	const onboardingModal =
		onboarding.steps && activeOrganizationId ? (
			<CloudOnboardingModal
				agentId={selectedAgent}
				onAccountAdded={onboarding.accountAdded}
				onCancel={(step) => {
					onboarding.cancel(step);
					toast(
						t({
							message:
								"Cloud setup is not finished, so your prompt was not sent. It is still in the composer.",
						}),
					);
				}}
				onFinished={() => {
					onboarding.finish();
					setSendAfterOnboarding(true);
				}}
				onRunOnThisComputer={(step) => {
					onboarding.cancel(step);
					handleSelectHostId(machineId);
					toast(
						t({
							message:
								"Switched to this computer. Press send to run your prompt here.",
						}),
					);
				}}
				onUseAgent={(agentId) => {
					setSelectedAgent(agentId);
					setPickedUnderCloud(true);
					onboarding.finish();
					setSendAfterOnboarding(true);
				}}
				onStepDone={onboarding.stepDone}
				organizationId={activeOrganizationId}
				steps={onboarding.steps}
			/>
		) : null;

	useEffect(() => {
		if (!isOpen || onboarding.steps) return;
		const handler = (e: KeyboardEvent) => {
			if (e.repeat || e.defaultPrevented) return;
			if (!isEnterSubmit(e, { requireMod: true })) return;
			e.preventDefault();
			handleSubmit();
		};
		window.addEventListener("keydown", handler);
		return () => window.removeEventListener("keydown", handler);
	}, [isOpen, onboarding.steps, handleSubmit]);

	const headerActions = (
		<>
			{selectedProject && !needsSetup && (
				<Tooltip>
					<TooltipTrigger asChild>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label={t({
								message: "Update naming instructions",
							})}
							className="size-7 text-muted-foreground"
							onClick={handleGoToNamingInstructions}
						>
							<Settings2Icon className="size-4" />
						</Button>
					</TooltipTrigger>
					<TooltipContent>
						<Trans>Update naming instructions for {selectedProject.name}</Trans>
					</TooltipContent>
				</Tooltip>
			)}
			<PromptHistoryCommand
				onSelect={applyPrompt}
				tooltipLabel={t({
					message: "Previous prompts",
				})}
			>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					aria-label={t({
						message: "Previous prompts",
					})}
					className="size-7 text-muted-foreground"
				>
					<HistoryIcon className="size-4" />
				</Button>
			</PromptHistoryCommand>
		</>
	);
	const samplePromptsList = (
		<SamplePrompts
			prompts={samplePrompts}
			onSelect={applyPrompt}
			onDismiss={handleDismissSamplePrompts}
			canDismiss={hasRealWorkspace}
			tier={samplePromptTier}
		/>
	);
	const setUpEnvironmentButton = setupPlan && (
		<SetUpEnvironmentButton
			onClick={() =>
				void runEnvironmentSetup({
					cloudPrompt: (_typed, environmentUrl) =>
						withEnvironmentSetupSkill(ENVIRONMENT_SETUP_PROMPT, environmentUrl),
					ignoreDraft: true,
				})
			}
			pending={isStarting}
		/>
	);
	const cloudSetupSteps = isCloudHost
		? onboarding.missingSteps(selectedAgent)
		: [];
	const cloudSetupHint = cloudSetupSteps.length > 0 && (
		<CloudSetupHint
			agentLabel={onboarding.agentLabel(selectedAgent)}
			steps={cloudSetupSteps}
		/>
	);
	const devicePicker = (
		<DevicePicker hostId={hostId} onSelectHostId={handleSelectHostId} />
	);
	const contextPickers = (
		<>
			<ProjectPickerPill
				selectedProject={selectedProject}
				projects={isCloudHost ? cloudHostProjects : projects}
				isSessionSelected={isSession}
				githubRepositories={isCloudHost ? github.repositories : []}
				githubConnection={isCloudHost ? github.connection : null}
				isLoading={!areProjectsReady || (isCloudHost && github.isLoading)}
				onSelectProject={handleSelectProject}
			/>
			{isCloudHost && (
				<EnvironmentPickerPill
					selectedEnvironment={resolvedEnvironment}
					linked={cloudSelection.linked}
					other={cloudSelection.other}
					projectName={isSession ? undefined : selectedProject?.name}
					onSelectEnvironment={handleSelectEnvironment}
					onCreateEnvironment={() => setIsCreatingEnvironment(true)}
					onManageEnvironments={() => {
						closeModal();
						void navigate({ to: "/settings/environments" });
					}}
					onEditEnvironment={(environmentId) => {
						closeModal();
						void navigate({
							to: "/settings/environments/$environmentId",
							params: { environmentId },
						});
					}}
					isLoading={environmentsQuery.isLoading}
				/>
			)}
			{activeOrganizationId && (
				<CreateEnvironmentFlow
					onOpenChange={(open) => {
						setIsCreatingEnvironment(open);
						if (!open) setDialogSendsDraft(false);
					}}
					agent={selectedAgent !== "none" ? selectedAgent : undefined}
					onStarted={dialogSendsDraft ? closeAndResetDraft : closeModal}
					setupPrompt={
						dialogSendsDraft && !isPromptEmpty
							? (environmentUrl) =>
									withEnvironmentSetupSkill(
										draftText(draft.promptDraft),
										environmentUrl,
									)
							: environmentSetupAgentPrompt
					}
					open={isCreatingEnvironment}
					organizationId={activeOrganizationId}
					project={
						isSession || !projectId
							? null
							: { id: projectId, repositoryFullName: projectRepositoryFullName }
					}
				/>
			)}
			{linkedPR ? (
				<>
					<CheckoutPickerPill
						checkout="worktree"
						onSelectCheckout={() => {}}
						disabled
					/>
					<span className="flex items-center gap-1 text-xs text-muted-foreground">
						<LuGitPullRequest className="size-3 shrink-0" />
						<Trans>based off PR #{linkedPR.prNumber}</Trans>
					</span>
				</>
			) : isCloudHost ? (
				<CompareBaseBranchPicker {...pickerProps} />
			) : isSession ? null : (
				<>
					<CheckoutPickerPill
						checkout={draft.checkout}
						onSelectCheckout={(checkout) => {
							setCheckoutDefault(checkout);
							updateDraft({ checkout });
						}}
					/>
					{draft.checkout === "worktree" && (
						<CompareBaseBranchPicker
							{...pickerProps}
							onChangeProjectLocation={handleGoToSetup}
						/>
					)}
				</>
			)}
		</>
	);
	const modePicker = pickerModes && (
		<ModePicker
			currentModeId={
				selectedMode ?? startModes?.defaultModeId ?? AGENT_DEFAULT_OPTION_ID
			}
			hiddenModeIds={startModes ? undefined : NO_HIDDEN_MODES}
			modes={pickerModes}
			onSelect={(modeId) =>
				setSelectedMode(
					modeId === AGENT_DEFAULT_OPTION_ID ||
						modeId === startModes?.defaultModeId
						? null
						: modeId,
				)
			}
		/>
	);
	const setupButton = needsSetup && (
		<Button
			type="button"
			variant="outline"
			size="sm"
			className="h-6 px-2 text-[11px] text-amber-500 hover:text-amber-500"
			onClick={handleGoToSetup}
		>
			<Trans>Set up project…</Trans>
		</Button>
	);

	if (isNewPage) {
		return (
			<ComposerDropZone
				data-theme-surface="new-workspace"
				className="absolute inset-0 z-40 flex flex-col overflow-y-auto bg-background"
			>
				{onboardingModal}
				{isParadevShell ? (
					<div className="absolute top-2 right-2 z-10 flex items-center gap-0.5">
						{headerActions}
					</div>
				) : (
					<PageHeader
						className="sticky top-0 z-10 w-full bg-background"
						end={
							<div className="flex items-center gap-0.5">{headerActions}</div>
						}
					/>
				)}
				<div className="flex flex-1 flex-col items-center justify-center px-6 py-10">
					<h1 className="sr-only">
						<Trans>What should we build next?</Trans>
					</h1>
					<GitHubStarPill
						surface="new_workspace"
						className="mb-6"
						reserveSpace
					/>
					<div className="relative flex w-full max-w-[592px] flex-col gap-2.5">
						{/* Out of flow, below the block: the composer is centred on
						the screen and must not move when the suggestions go. */}
						<div className="absolute inset-x-0 top-full mt-3 flex flex-col items-start gap-2">
							{cloudSetupHint}
							{setUpEnvironmentButton}
							<AnimatePresence initial={false}>
								{isPromptEmpty &&
									!samplePromptsPending &&
									!samplePromptsDismissed && (
										<motion.div
											key="sample-prompts"
											initial={{ opacity: 0, y: 12 }}
											animate={{ opacity: 1, y: 0 }}
											exit={{ opacity: 0, transition: { duration: 0 } }}
											transition={{
												type: "tween",
												duration: 0.15,
												ease: "easeOut",
											}}
											className="w-full"
										>
											{samplePromptsList}
										</motion.div>
									)}
							</AnimatePresence>
						</div>
						<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
							<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
								{contextPickers}
							</div>
							{devicePicker}
						</div>
						<AgentComposer
							layout="inline"
							allowEmptySubmit
							autoFocus
							draft={{
								segments: draft.promptDraft,
								attachments: draft.promptAttachments,
							}}
							disabled={needsSetup}
							key={`${resetKey}-${promptSeed}`}
							onDraftChange={({ segments, attachments }) =>
								updateDraft({
									promptDraft: segments,
									promptAttachments: attachments,
								})
							}
							onSubmit={() => {
								handleSubmit();
								return false;
							}}
							mentionProviders={mentionProviders}
							pending={isStarting}
							placeholder={t({ message: "Do anything in Paradev" })}
						/>
						<div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1">
							<div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
								{modePicker}
							</div>
							<div className="flex shrink-0 items-center gap-1.5">
								{setupButton}
								{agentSwitcher && (
									<ModelPicker
										agentSwitcher={agentSwitcher}
										configOptions={launchOptions}
										onOpenChange={setModelPickerOpen}
										onSelect={selectLaunchOption}
										open={modelPickerOpen}
									/>
								)}
							</div>
						</div>
					</div>
				</div>
			</ComposerDropZone>
		);
	}

	// ── Render ───────────────────────────────────────────────────────
	return (
		<ComposerDropZone
			data-theme-surface="new-workspace"
			className="absolute inset-0 z-40 flex flex-col items-center overflow-y-auto bg-background"
		>
			{onboardingModal}
			<PageHeader
				className="sticky top-0 z-10 w-full bg-background"
				end={<div className="flex items-center gap-0.5">{headerActions}</div>}
			/>
			<div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 flex-col items-center gap-8 [@media(max-height:640px)]:hidden">
				<SupersetIcon className="h-10 w-auto text-muted-foreground/70" />
				<h1 className="text-center text-3xl font-medium text-foreground/90">
					<Trans>What should we build next?</Trans>
				</h1>
				<GitHubStarPill
					surface="new_workspace"
					className="pointer-events-auto"
					reserveSpace
				/>
			</div>
			<div className="flex w-full flex-1 flex-col items-center justify-end px-6 pb-8">
				{/* On short windows the editor stops before the centred heading. */}
				<div className="relative flex w-full max-w-[592px] flex-col [--prompt-input-max-height:max(4.5rem,calc(50vh-16rem))]">
					<AnimatePresence initial={false}>
						{isPromptEmpty &&
							!samplePromptsPending &&
							!samplePromptsDismissed && (
								<motion.div
									key="sample-prompts"
									initial={{ opacity: 0, y: 12 }}
									animate={{ opacity: 1, y: 0 }}
									exit={{ opacity: 0, transition: { duration: 0 } }}
									transition={{
										type: "tween",
										duration: 0.15,
										ease: "easeOut",
									}}
									// In flow, not absolute: the heading above is the flex-1
									// spacer, so it absorbs this block's height and the composer
									// stays put. Positioning it out of flow let tall suggestion
									// sets overlap the heading instead.
									className="mb-1"
								>
									{samplePromptsList}
								</motion.div>
							)}
					</AnimatePresence>
					{cloudSetupHint && <div className="mb-2 flex">{cloudSetupHint}</div>}
					{setUpEnvironmentButton && (
						<div className="mb-2 flex">{setUpEnvironmentButton}</div>
					)}
					<AgentComposer
						allowEmptySubmit
						autoFocus
						draft={{
							segments: draft.promptDraft,
							attachments: draft.promptAttachments,
						}}
						disabled={needsSetup}
						key={`${resetKey}-${promptSeed}-${placeholderRoll}`}
						onDraftChange={({ segments, attachments }) =>
							updateDraft({
								promptDraft: segments,
								promptAttachments: attachments,
							})
						}
						onSubmit={() => {
							handleSubmit();
							return false;
						}}
						mentionProviders={mentionProviders}
						pending={isStarting}
						placeholder={promptPlaceholder}
						toolbar={modePicker}
						toolbarEnd={
							agentSwitcher && (
								<ModelPicker
									agentSwitcher={agentSwitcher}
									configOptions={launchOptions}
									onOpenChange={setModelPickerOpen}
									onSelect={selectLaunchOption}
									open={modelPickerOpen}
								/>
							)
						}
					/>
					<div className="mt-2 flex items-center justify-between gap-2">
						<div className="flex min-w-0 flex-1 items-center gap-2">
							{devicePicker}
							{contextPickers}
						</div>
						{setupButton}
					</div>
				</div>
			</div>
		</ComposerDropZone>
	);
}
