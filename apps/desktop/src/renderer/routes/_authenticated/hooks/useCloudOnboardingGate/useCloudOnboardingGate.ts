import { signsInOnWorkspace } from "@superset/shared/cloud-agent-launch";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useCloudOnboarded } from "renderer/hooks/useCloudOnboarded";
import { track } from "renderer/lib/analytics";
import type {
	AddedAgentAccount,
	CloudOnboardingScreen,
	CloudOnboardingStep,
} from "renderer/routes/_authenticated/components/CloudOnboardingModal";
import {
	isCloudAgentReady,
	useCloudAccountAgents,
} from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { useCloudOnboardingStore } from "renderer/routes/_authenticated/stores/cloudOnboardingStore";
import { trackProOnboardingView } from "renderer/routes/_authenticated/utils/trackProOnboardingView";
import { applyCloudOnboardingDecision } from "./utils/applyCloudOnboardingDecision";
import { cloudOnboardingStarted } from "./utils/cloudOnboardingStarted";
import { firstStartThisSession } from "./utils/firstStartThisSession";
import { firstThisSession } from "./utils/firstThisSession";
import { launchOnboardingSteps } from "./utils/launchOnboardingSteps";
import { pickCloudOnboardingSteps } from "./utils/pickCloudOnboardingSteps";
import { recheckOnboardingRequirements } from "./utils/recheckOnboardingRequirements";

/** Opened with no prompt: on app start, when the plan gains cloud, or from the getting-started card. */
export type CloudOnboardingOpenTrigger = "launch" | "upgrade" | "checklist";

/** `send`: holding a cloud send. */
export type CloudOnboardingTrigger = CloudOnboardingOpenTrigger | "send";

/**
 * Holds a cloud send until the person finished onboarding and the picked agent
 * is set up, or opens onboarding on its own when the app starts. Keeps the
 * steps of the open modal.
 */
export function useCloudOnboardingGate({
	enabled,
	organizationId,
	forLaunch = false,
}: {
	enabled: boolean;
	organizationId: string | null;
	/** Checks the steps even for someone marked onboarded who has no cloud workspace. */
	forLaunch?: boolean;
}) {
	const { onboarded, markOnboarded } = useCloudOnboarded({ enabled });
	const checking =
		enabled && !!organizationId && (onboarded === false || forLaunch);
	const github = useGitHubConnection(organizationId ?? "", checking);
	const accounts = useCloudAccountAgents({ enabled });
	const [openState, setOpen] = useState<{
		/** The organization it opened for; a switch hides it. */
		organizationId: string;
		steps: CloudOnboardingStep[];
		/** The steps that were not done when it opened. */
		missing: CloudOnboardingStep[];
		firstTime: boolean;
		agentId: string;
		trigger: CloudOnboardingTrigger;
	} | null>(null);
	const open =
		openState && openState.organizationId === organizationId ? openState : null;
	const stale = openState !== null && open === null;
	useEffect(() => {
		if (stale) setOpen(null);
	}, [stale]);
	const setOnboardingOpen = useCloudOnboardingStore((s) => s.setOpen);
	const isOpen = open !== null;
	useEffect(() => {
		if (!isOpen) return;
		setOnboardingOpen(true);
		return () => setOnboardingOpen(false);
	}, [isOpen, setOnboardingOpen]);

	const groups = useMemo(
		() => (organizationId ? { $groups: { organization: organizationId } } : {}),
		[organizationId],
	);

	const githubAppInstalled = github.isLoading ? undefined : github.appInstalled;

	const decide = useCallback(
		(agentId: string, { firstTime = false } = {}) => {
			const agent = accounts.agents.find(({ id }) => id === agentId);
			const isAgentReady =
				accounts.isError || !agent || isCloudAgentReady(agent)
					? true
					: accounts.hasAccount === undefined
						? undefined
						: false;
			return pickCloudOnboardingSteps({
				onboarded: firstTime ? false : onboarded,
				githubAppInstalled,
				accountsFailed:
					accounts.isError && !agent?.builtIn && !signsInOnWorkspace(agentId),
				isAgentReady,
			});
		},
		[
			accounts.agents,
			accounts.hasAccount,
			accounts.isError,
			onboarded,
			githubAppInstalled,
		],
	);

	const isWaiting = useCallback(
		(agentId: string) => decide(agentId).kind === "loading",
		[decide],
	);

	const missingSteps = useCallback(
		(agentId: string): CloudOnboardingStep[] => {
			const decision = decide(agentId);
			if (decision.kind !== "steps") return [];
			return accounts.isError
				? decision.steps.filter((step) => step !== "account")
				: decision.steps;
		},
		[decide, accounts.isError],
	);

	const agentLabel = useCallback(
		(agentId: string) =>
			accounts.agents.find(({ id }) => id === agentId)?.label ?? agentId,
		[accounts.agents],
	);

	const reportStarted = useCallback(
		(steps: CloudOnboardingStep[], trigger: CloudOnboardingTrigger) => {
			if (organizationId && firstStartThisSession(organizationId, trigger)) {
				track("cloud_onboarding_started", { steps, trigger, ...groups });
			}
		},
		[organizationId, groups],
	);

	const check = useCallback(
		(agentId: string) => {
			const decision = decide(agentId);
			const started = cloudOnboardingStarted(onboarded, decision);
			if (started) reportStarted(started.steps, "send");
			return applyCloudOnboardingDecision(decision, {
				markOnboarded,
				openOnboarding: (steps) => {
					if (!organizationId) return;
					setOpen({
						organizationId,
						steps,
						missing: steps,
						firstTime: onboarded === false,
						agentId,
						trigger: "send",
					});
				},
			});
		},
		[decide, onboarded, markOnboarded, reportStarted, organizationId],
	);

	/** `none`: nothing to set up, so the person goes straight to their first task. */
	const openOnLaunch = useCallback(
		(
			agentId: string,
			trigger: CloudOnboardingOpenTrigger,
		): "wait" | "open" | "none" => {
			const decision = decide(agentId, { firstTime: true });
			const steps = launchOnboardingSteps(decision, {
				accountsFailed: accounts.isError,
				workspaceSignIn: signsInOnWorkspace(agentId),
				userAsked: trigger === "checklist",
			});
			if (steps === "wait") {
				if (
					accounts.isError &&
					organizationId &&
					firstThisSession(`${organizationId}:waiting`)
				) {
					track("cloud_onboarding_waiting", {
						reason: "accounts_failed",
						trigger,
						...groups,
					});
				}
				return "wait";
			}
			if (steps === "none") {
				markOnboarded();
				return "none";
			}
			if (!organizationId) return "wait";
			const missing = decision.kind === "steps" ? decision.steps : steps;
			reportStarted(missing, trigger);
			setOpen({
				organizationId,
				steps,
				missing,
				firstTime: true,
				agentId,
				trigger,
			});
			return "open";
		},
		[
			decide,
			accounts.isError,
			organizationId,
			groups,
			markOnboarded,
			reportStarted,
		],
	);

	const firstTime = open?.firstTime ?? false;
	const missing = open?.missing;
	const stepShown = useCallback(
		(step: CloudOnboardingScreen) => {
			if (firstTime) {
				trackProOnboardingView(
					step === "account" ? "agent" : step,
					organizationId,
					step === "welcome" ? {} : { already_done: !missing?.includes(step) },
				);
			}
		},
		[firstTime, missing, organizationId],
	);
	const stepDone = useCallback(() => {
		if (firstTime) recheckOnboardingRequirements("onboarding");
	}, [firstTime]);
	const accountAdded = useCallback(
		(_account: AddedAgentAccount) => {
			if (firstTime) recheckOnboardingRequirements("onboarding");
		},
		[firstTime],
	);
	const finish = useCallback(() => {
		if (open?.firstTime) recheckOnboardingRequirements("onboarding");
		markOnboarded();
		setOpen(null);
	}, [open, markOnboarded]);
	const cancel = useCallback(
		(
			step: CloudOnboardingScreen | null,
			{ dontShowAgain = false }: { dontShowAgain?: boolean } = {},
		) => {
			if (open?.firstTime) {
				track("onboarding_skipped", {
					flow: "pro",
					step: step === "account" ? "agent" : step,
					trigger: open.trigger,
					dont_show_again: dontShowAgain,
					...(step === "account" ? { agent: open.agentId } : {}),
					...groups,
					$set: { pro_onboarding_used: false },
				});
			}
			setOpen(null);
		},
		[open, groups],
	);

	return {
		check,
		openOnLaunch,
		isWaiting,
		missingSteps,
		agentLabel,
		steps: open?.steps ?? null,
		openAgentId: open?.agentId ?? null,
		stepShown,
		stepDone,
		accountAdded,
		finish,
		cancel,
	};
}
