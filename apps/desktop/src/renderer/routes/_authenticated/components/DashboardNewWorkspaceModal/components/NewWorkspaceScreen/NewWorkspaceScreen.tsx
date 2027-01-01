import { Trans, useLingui } from "@lingui/react/macro";
import {
	acpHarnessForPreset,
	acpStartModes,
	isSpeedOption,
} from "@superset/chat/core";
import { ComposerDropZone } from "@superset/chat-ui/ComposerDropZone";
import {
	draftText,
	type PromptInputHandle,
	type PromptInputSubmitPayload,
} from "@superset/chat-ui/PromptInput";
import { errorMessage } from "@superset/i18n/errors";
import {
	getAgentModeSupport,
	modelTraitsOf,
	pickModelVariant,
} from "@superset/shared/agent-models";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import { startableCloudEnvironments } from "@superset/shared/cloud-environments";
import {
	ENVIRONMENT_SETUP_PROMPT,
	environmentSetupAgentPrompt,
	withEnvironmentSetupSkill,
} from "@superset/shared/environment-setup-prompt";
import { CLOUD_HOST_ID } from "@superset/shared/host-routing";
import { hostLaunchesChatWithEffort } from "@superset/shared/host-version";
import { Button } from "@superset/ui/button";
import { isEnterSubmit } from "@superset/ui/lib/keyboard";
import { toast } from "@superset/ui/sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { HistoryIcon, Settings2Icon } from "lucide-react";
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
import { useAgentLaunchPreferences } from "renderer/hooks/useAgentLaunchPreferences";
import { useCloudAgentChoices } from "renderer/hooks/useCloudAgentChoices";
import { useNewWorkspacePage } from "renderer/hooks/useNewWorkspacePage";
import { useParadevShell } from "renderer/hooks/useParadevShell";
import { usePresetChoice } from "renderer/hooks/usePresetChoice";
import { useRelayUrl } from "renderer/hooks/useRelayUrl";
import { useSelectedHostProjectIds } from "renderer/hooks/useSelectedHostProjectIds";
import { track } from "renderer/lib/analytics";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { showHostServiceUnavailableToast } from "renderer/lib/host-service-unavailable";
import { portableAgentValue } from "renderer/routes/_authenticated/_dashboard/automations/utils/agentIdentity";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";
import { useAppCommands } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatSession/components/Composer/hooks/useAppCommands";
import { composerMenuCommands } from "renderer/routes/_authenticated/_dashboard/workspace/$workspaceId/hooks/usePaneRegistry/components/ChatSession/utils/agentMenuCommands";
import { AgentComposer } from "renderer/routes/_authenticated/components/AgentComposer";
import {
	type AgentSwitcher,
	ModelPicker,
} from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker";
import { launchPresetIdOf } from "renderer/routes/_authenticated/components/AgentComposer/components/ModelPicker/hooks/useLaunchModelCatalogs";
import { ModePicker } from "renderer/routes/_authenticated/components/AgentComposer/components/ModePicker";
import { useGitHubMentionProviders } from "renderer/routes/_authenticated/components/AgentComposer/hooks/useGitHubMentionProviders";
import { draftLinkedContext } from "renderer/routes/_authenticated/components/AgentComposer/utils/linkedContextChips";
import {
	CloudOnboardingModal,
	type CloudOnboardingScreen,
} from "renderer/routes/_authenticated/components/CloudOnboardingModal";
import { CreateEnvironmentFlow } from "renderer/routes/_authenticated/components/CreateEnvironmentFlow";
import { EnvironmentPickerPill } from "renderer/routes/_authenticated/components/EnvironmentPickerPill";
import { SetUpEnvironmentButton } from "renderer/routes/_authenticated/components/SetUpEnvironmentButton";
import { useCloudOnboardingGate } from "renderer/routes/_authenticated/hooks/useCloudOnboardingGate";
import { useDefaultCloudAgent } from "renderer/routes/_authenticated/hooks/useDefaultCloudAgent";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { useCloudOnboardingStore } from "renderer/routes/_authenticated/stores/cloudOnboardingStore";
import { resolveCloudChoices } from "renderer/routes/_authenticated/utils/resolveCloudChoices";
import { useNewWorkspacePromptContext } from "renderer/stores/new-workspace-prompt-context";
import {
	environmentBranchKey,
	NO_PROJECT_KEY,
	useWorkspaceCreateDefaultsStore,
} from "renderer/stores/workspace-create-defaults";
import { useDashboardNewWorkspaceDraft } from "../../DashboardNewWorkspaceDraftContext";
import { resolveRemoteHostPresence } from "../../utils/resolveRemoteHostPresence";
import { withoutPlan } from "../../utils/withoutPlan";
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
	MODE_STORAGE_KEY,
	type WorkspaceCreateAgent,
} from "../DashboardNewWorkspaceForm/PromptGroup/types";
import { CloudSetupHint } from "./components/CloudSetupHint";
import { SamplePrompts } from "./components/SamplePrompts";
import { PROMPT_PLACEHOLDERS } from "./components/SamplePrompts/constants";
import { SupersetIcon } from "./components/SupersetIcon";
import { useBaseBranchReset } from "./hooks/useBaseBranchReset";
import { useConsumeHostIntent } from "./hooks/useConsumeHostIntent";
import { useCreateProjectEnvironment } from "./hooks/useCreateProjectEnvironment";
import { useGitHubRepositoryProjects } from "./hooks/useGitHubRepositoryProjects";
import { useLaunchAgentCommands } from "./hooks/useLaunchAgentCommands";
import { useLaunchSelection } from "./hooks/useLaunchSelection";
import { useLinkedIssueNaming } from "./hooks/useLinkedIssueNaming";
import { useSamplePromptSelection } from "./hooks/useSamplePromptSelection";
import { useWorkspaceSettingMentionProviders } from "./hooks/useWorkspaceSettingMentionProviders";
import {
	isLaunchTraitOption,
	LAUNCH_EFFORT_OPTION_ID,
	LAUNCH_MODEL_OPTION_ID,
	launchConfigOptions,
} from "./utils/launchConfigOptions";
import {
	type PendingEnvironmentSetup,
	planEnvironmentSetup,
} from "./utils/planEnvironmentSetup";
import { resolveLaunchHost } from "./utils/resolveLaunchHost";
import {
	type LaunchProjectPick,
	resolveLaunchProject,
	toLaunchProject,
} from "./utils/resolveLaunchProject";

const NO_HIDDEN_MODES: ReadonlySet<string> = new Set();
const DIRECT_MODE_ID = "direct";
const PLAN_MODE_ID = "plan";

const SAMPLE_PROMPT_COUNT = 3;

interface NewWorkspaceScreenProps {
	isOpen: boolean;
	preSelectedProjectId: string | null;
	/** Open with "No project" (session) preselected. */
	preSelectedSession?: boolean;
	/** Open targeting this host instead of the remembered one. */
	preSelectedHostId?: string | null;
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
}: NewWorkspaceScreenProps) {
	const { t } = useLingui();
	const isParadevShell = useParadevShell();
	const isNewPage = useNewWorkspacePage();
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
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id ?? null;

	const setLastProjectId = useWorkspaceCreateDefaultsStore(
		(state) => state.setLastProjectId,
	);
	const lastHostId = useWorkspaceCreateDefaultsStore(
		(state) => state.lastHostId,
	);
	const setLastHostId = useWorkspaceCreateDefaultsStore(
		(state) => state.setLastHostId,
	);
	const firstTask = useCloudOnboardingStore((s) => s.firstTask);
	const clearFirstTask = useCloudOnboardingStore((s) => s.clearFirstTask);
	const ownFirstTask =
		firstTask?.userId === userId &&
		firstTask.organizationId === activeOrganizationId
			? firstTask
			: null;
	const firstTaskFromOnboarding = ownFirstTask !== null;
	const dropFirstTask = useCallback(() => {
		if (ownFirstTask) clearFirstTask(ownFirstTask);
	}, [ownFirstTask, clearFirstTask]);
	const handleSelectHostId = useCallback(
		(next: string | null) => {
			if (next !== CLOUD_HOST_ID) dropFirstTask();
			setLastHostId(next);
		},
		[setLastHostId, dropFirstTask],
	);
	const hostId = resolveLaunchHost({
		intentHostId:
			preSelectedHostId ?? (firstTaskFromOnboarding ? CLOUD_HOST_ID : null),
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
		saveHost: handleSelectHostId,
		clearIntent: clearHostIntent,
	});
	const isCloudHost = hostId === CLOUD_HOST_ID;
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
		enabled: isCloudHost && !cloudNotOnPlan && !!activeOrganizationId,
		organizationId: activeOrganizationId,
	});
	const [onboardingShowedGitHub, setOnboardingShowedGitHub] = useState(false);
	const handleOnboardingStepShown = useCallback(
		(step: CloudOnboardingScreen) => {
			if (step === "github") setOnboardingShowedGitHub(true);
			onboarding.stepShown(step);
		},
		[onboarding.stepShown],
	);
	const [sendAfterOnboarding, setSendAfterOnboarding] = useState(false);
	const [heldSend, setHeldSend] = useState<{
		fromOnboarding: boolean;
		prompt: string;
	} | null>(null);
	const isCloudTargetLoading =
		environmentsQuery.isLoading || github.isLoading || !areProjectsReady;
	const [isCreatingEnvironment, setIsCreatingEnvironment] = useState(false);
	const [dialogSendsDraft, setDialogSendsDraft] = useState(false);
	const [dialogFromOnboarding, setDialogFromOnboarding] = useState(false);
	const [pendingSetup, setPendingSetup] =
		useState<PendingEnvironmentSetup | null>(null);
	const needsEnvironment =
		isCloudHost &&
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
	const { choices, selection, setModel, setEffort, launchModel, launchEffort } =
		useLaunchSelection({
			agents: agentConfigs,
			selectedAgent,
			selectedPresetId,
			hostUrl: launchHostUrl,
			projectId: isCloudHost ? undefined : (projectId ?? undefined),
		});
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
							id: DIRECT_MODE_ID,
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
	const [savedMode, setSelectedMode] = usePresetChoice(
		MODE_STORAGE_KEY,
		pickerModes ? selectedPresetId : null,
	);
	const planAgentKey = `${selectedAgent}:${selectedPresetId}`;
	const planForAgent = draft.planForAgent;
	useEffect(() => {
		if (!agentsFetched) return;
		if (planForAgent !== null && planForAgent !== planAgentKey) {
			updateDraft({ planForAgent: null });
		}
	}, [agentsFetched, planForAgent, planAgentKey, updateDraft]);
	const agentCommands = useLaunchAgentCommands({
		hostUrl:
			acpChatEnabled && acpHarnessForPreset(selectedPresetId) && !isCloudHost
				? launchHostUrl
				: null,
		agent: selectedAgent,
		projectId: projectId ?? undefined,
	});
	const selectedMode =
		planForAgent === planAgentKey
			? PLAN_MODE_ID
			: savedMode && validModeIds?.includes(savedMode)
				? savedMode
				: null;
	const modeForLaunch = pickerModes ? selectedMode : null;
	const launchOptions = useMemo(
		() =>
			launchConfigOptions(selection, {
				model: t({ message: "Model" }),
				effort: t({ message: "Effort" }),
				traits: {
					fast: t({ message: "Fast" }),
					thinking: t({ message: "Thinking" }),
				},
				on: t({ message: "On" }),
				off: t({ message: "Off" }),
			}),
		[selection, t],
	);
	const [modelPickerOpen, setModelPickerOpen] = useState(false);
	const selectLaunchOption = useCallback(
		(configId: string, value: string) => {
			const models = selection.models ?? [];
			const current = selection.model?.id;
			if (configId === LAUNCH_MODEL_OPTION_ID) {
				setModel(
					current
						? pickModelVariant(
								models,
								value,
								{},
								modelTraitsOf(models, current),
							)
						: value,
				);
			} else if (configId === LAUNCH_EFFORT_OPTION_ID) {
				setEffort(value);
			} else if (isLaunchTraitOption(configId) && current) {
				setModel(
					pickModelVariant(models, current, { [configId]: value === "on" }),
				);
			}
		},
		[selection, setEffort, setModel],
	);
	const pendingSwitchModel = useRef<{
		agent: WorkspaceCreateAgent;
		model: string;
	} | null>(null);
	useEffect(() => {
		const pending = pendingSwitchModel.current;
		if (!pending || pending.agent !== selectedAgent) return;
		pendingSwitchModel.current = null;
		setModel(pending.model);
	}, [selectedAgent, setModel]);
	const agentSwitcher = useMemo<AgentSwitcher | undefined>(() => {
		if (selectedAgent === "none") return undefined;
		return {
			currentPresetId: selectedAgent,
			agents: choices,
			onSwitch: (agentId, model) => {
				pendingSwitchModel.current = {
					agent: agentId,
					model: model.id,
				};
				setSelectedAgent(agentId);
				if (isCloudHost) setPickedUnderCloud(true);
			},
		};
	}, [selectedAgent, setSelectedAgent, choices, isCloudHost]);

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
	const cloudChecksPending =
		isCloudHost &&
		(isCloudTargetLoading || onboarding.isWaiting(selectedAgent));
	const dictationSendTarget =
		cloudChecksPending || heldSend
			? undefined
			: JSON.stringify([
					activeOrganizationId,
					hostId,
					projectId,
					isSession,
					resolvedEnvironment?.id,
					draft.checkout,
					draft.baseBranch,
					selectedAgent,
					modeForLaunch,
					launchModel,
					launchEffort,
				]);
	const { submitWorkspace: createWorkspace, isCreating } = useSubmitWorkspace(
		projectId,
		selectedAgent,
		selectedPresetId,
		launchModel,
		launchEffort,
		modeForLaunch,
		uploadAttachments,
		promptContext,
		resolvedEnvironment?.id ?? null,
		hostId,
		isSession,
		hostLaunchesChatWithEffort(launchHostInfo.data?.version),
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
			fromOnboarding = firstTaskFromOnboarding && isCloudHost,
		}: {
			cloudPrompt: (typed: string, environmentUrl: string) => string;
			ignoreDraft: boolean;
			fromOnboarding?: boolean;
		}) => {
			if (!setupPlan || setupInFlightRef.current) return;
			if (setupPlan.kind === "dialog") {
				setDialogSendsDraft(!ignoreDraft);
				setDialogFromOnboarding(fromOnboarding);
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
				if (started) {
					setPendingSetup(null);
					if (fromOnboarding) dropFirstTask();
				}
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
			firstTaskFromOnboarding,
			isCloudHost,
			dropFirstTask,
		],
	);

	const isStarting = isCreating || isCreatingProjectEnvironment;
	const handleSubmit = useCallback(
		({ fromOnboarding = firstTaskFromOnboarding && isCloudHost } = {}) => {
			if (isStarting) return;
			if (needsSetup) {
				handleGoToSetup();
				return;
			}
			if (isCloudHost) {
				if (cloudNotOnPlan) {
					paywall(GATED_FEATURES.CLOUD_WORKSPACES);
					return;
				}
				const next = cloudChecksPending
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
			void createWorkspace({ fromOnboarding }).then((started) => {
				if (started && fromOnboarding) dropFirstTask();
			});
		},
		[
			activeHostUrl,
			isCloudHost,
			cloudNotOnPlan,
			onboarding.check,
			cloudChecksPending,
			heldSend,
			draft.promptDraft,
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
			firstTaskFromOnboarding,
			dropFirstTask,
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
		if (cloudChecksPending) return;
		setHeldSend(null);
		handleSubmit({ fromOnboarding: heldSend.fromOnboarding });
	}, [
		heldSend,
		draft.promptDraft,
		t,
		isCloudHost,
		cloudChecksPending,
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
				onStepDone={onboarding.stepDone}
				onStepShown={handleOnboardingStepShown}
				organizationId={activeOrganizationId}
				steps={onboarding.steps}
			/>
		) : null;

	const composerRef = useRef<PromptInputHandle>(null);
	const setLaunchMode = useCallback(
		(modeId: string) => {
			if (modeId === PLAN_MODE_ID) {
				return updateDraft({ planForAgent: planAgentKey });
			}
			updateDraft({ planForAgent: null });
			setSelectedMode(modeId === startModes?.defaultModeId ? null : modeId);
		},
		[planAgentKey, setSelectedMode, startModes, updateDraft],
	);
	const openModelPicker = useCallback(() => setModelPickerOpen(true), []);
	const speedOptions = useMemo(
		() => launchOptions.filter(isSpeedOption),
		[launchOptions],
	);
	const onThisDevice = hostId === machineId;
	const selectedAgentConfig = agentConfigs.find(
		(candidate) => candidate.id === selectedAgent,
	);
	const automationAgent = onThisDevice
		? selectedAgent !== "none"
			? selectedAgent
			: undefined
		: selectedAgentConfig
			? portableAgentValue(agentConfigs, selectedAgentConfig)
			: undefined;
	const cloudEnvironmentId = resolvedEnvironment?.id;
	const automationHost = useMemo(() => {
		if (!hostId) return null;
		if (!isCloudHost) return { id: hostId };
		return cloudEnvironmentId
			? { id: hostId, environmentId: cloudEnvironmentId }
			: null;
	}, [hostId, isCloudHost, cloudEnvironmentId]);
	const appCommands = useAppCommands({
		inputRef: composerRef,
		availableCommands: agentCommands,
		projectId,
		...(selectedPresetId ? { presetId: selectedPresetId } : {}),
		...(automationAgent ? { automationAgent } : {}),
		...(automationHost ? { automationHost } : {}),
		canCreateAutomation: automationHost !== null,
		configOptions: speedOptions,
		onSetConfigOption: selectLaunchOption,
		...(startModes
			? {
					modes: [...startModes.modes],
					currentModeId: selectedMode ?? startModes.defaultModeId,
					onSetMode: setLaunchMode,
				}
			: {}),
		...(agentSwitcher ? { openModelPicker } : {}),
		toSubagent: false,
	});
	const { commands: appMenuCommands, hiddenAgentNames } = appCommands;
	const composerCommands = useMemo(
		() =>
			composerMenuCommands(
				{ commands: appMenuCommands, hiddenAgentNames },
				agentCommands,
				{
					commands: t({ message: "Commands" }),
					mcp: t({ message: "MCP Server Commands" }),
				},
			),
		[appMenuCommands, hiddenAgentNames, agentCommands, t],
	);
	const runAppCommand = appCommands.runTyped;
	const runTypedCommand = useCallback(
		(text: string, withAttachments: boolean) =>
			automationHost === null && /^\/automation(\s|$)/.test(text.trim())
				? "kept"
				: runAppCommand(text, withAttachments),
		[automationHost, runAppCommand],
	);
	const [submitInPlan, setSubmitInPlan] = useState(false);
	useEffect(() => {
		if (!submitInPlan) return;
		setSubmitInPlan(false);
		if (planForAgent === planAgentKey) handleSubmit();
	}, [submitInPlan, planForAgent, planAgentKey, handleSubmit]);
	const submitTyped = useCallback(
		(text: string, withAttachments: boolean) => {
			const typed = runTypedCommand(text, withAttachments);
			if (typed === "not-app") handleSubmit();
			else if (typeof typed === "object") {
				typed.apply();
				setSubmitInPlan(true);
			}
			return typed === "ran";
		},
		[handleSubmit, runTypedCommand],
	);
	const submitPrompt = useCallback(
		({ text, files }: PromptInputSubmitPayload) =>
			submitTyped(text, files.length > 0) ? undefined : false,
		[submitTyped],
	);

	const draftHasAttachments = draft.promptAttachments.length > 0;
	useEffect(() => {
		if (!isOpen || onboarding.steps) return;
		const handler = (e: KeyboardEvent) => {
			if (e.repeat || e.defaultPrevented) return;
			if (!isEnterSubmit(e, { requireMod: true })) return;
			e.preventDefault();
			if (submitTyped(draftText(draft.promptDraft), draftHasAttachments)) {
				updateDraft({ promptDraft: [] });
				composerRef.current?.clearText();
			}
		};
		window.addEventListener("keydown", handler);
		return () => window.removeEventListener("keydown", handler);
	}, [
		isOpen,
		onboarding.steps,
		submitTyped,
		draft.promptDraft,
		draftHasAttachments,
		updateDraft,
	]);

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
					onCreateEnvironment={() => {
						setDialogFromOnboarding(firstTaskFromOnboarding);
						setIsCreatingEnvironment(true);
					}}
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
						if (!open) {
							setDialogSendsDraft(false);
							setDialogFromOnboarding(false);
						}
					}}
					agent={selectedAgent !== "none" ? selectedAgent : undefined}
					onStarted={() => {
						if (dialogFromOnboarding) dropFirstTask();
						(dialogSendsDraft ? closeAndResetDraft : closeModal)();
					}}
					mode={
						dialogSendsDraft && planForAgent === planAgentKey
							? PLAN_MODE_ID
							: undefined
					}
					fromOnboarding={dialogFromOnboarding}
					githubStepPassed={
						dialogFromOnboarding &&
						(onboardingShowedGitHub || ownFirstTask?.showedGitHub === true)
					}
					setupPrompt={
						dialogSendsDraft && !isPromptEmpty
							? (environmentUrl) =>
									withEnvironmentSetupSkill(
										planForAgent === null
											? draftText(draft.promptDraft)
											: withoutPlan(draftText(draft.promptDraft)),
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
				selectedMode ?? startModes?.defaultModeId ?? DIRECT_MODE_ID
			}
			hiddenModeIds={startModes ? undefined : NO_HIDDEN_MODES}
			modes={pickerModes}
			onSelect={(modeId) => {
				updateDraft({ planForAgent: null });
				setSelectedMode(
					modeId === DIRECT_MODE_ID || modeId === startModes?.defaultModeId
						? null
						: modeId,
				);
			}}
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
							ref={composerRef}
							layout="inline"
							allowEmptySubmit
							dictationSendTarget={dictationSendTarget}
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
							onSubmit={submitPrompt}
							commands={composerCommands}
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
						ref={composerRef}
						allowEmptySubmit
						dictationSendTarget={dictationSendTarget}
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
						onSubmit={submitPrompt}
						commands={composerCommands}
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
