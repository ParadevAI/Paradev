import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCloudOnboarded } from "renderer/hooks/useCloudOnboarded";
import { track } from "renderer/lib/analytics";
import {
	isCloudAgentReady,
	useCloudAccountAgents,
} from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import type {
	AddedAgentAccount,
	CloudOnboardingStep,
} from "../../components/CloudOnboardingModal";
import {
	alreadyMetRequirements,
	type OnboardingRequirement,
} from "./utils/alreadyMetRequirements";
import { applyCloudOnboardingDecision } from "./utils/applyCloudOnboardingDecision";
import { cloudOnboardingStarted } from "./utils/cloudOnboardingStarted";
import { firstThisSession } from "./utils/firstThisSession";
import { pickCloudOnboardingSteps } from "./utils/pickCloudOnboardingSteps";
import { reportOnboardingRequirement } from "./utils/reportOnboardingRequirement";
import { type RequirementState, viaWhenMet } from "./utils/viaWhenMet";

/**
 * Holds a cloud send until the person finished onboarding and the picked agent
 * is set up. Keeps the steps of the open modal.
 */
export function useCloudOnboardingGate({
	enabled,
	organizationId,
	hasEnvironment,
}: {
	enabled: boolean;
	organizationId: string | null;
	hasEnvironment: boolean | undefined;
}) {
	const { onboarded, markOnboarded } = useCloudOnboarded({ enabled });
	const checking = enabled && onboarded === false && !!organizationId;
	const github = useGitHubConnection(organizationId ?? "", checking);
	const accounts = useCloudAccountAgents({ enabled });
	const [open, setOpen] = useState<{
		steps: CloudOnboardingStep[];
		firstTime: boolean;
		agentId: string;
		organizationId: string | null;
	} | null>(null);
	const finishedIn = useRef<string | null>(null);
	const environmentLoadingAtStartIn = useRef<string | null>(null);

	const report = useCallback(
		(
			step: OnboardingRequirement,
			properties: Parameters<typeof reportOnboardingRequirement>[1],
		) => {
			if (
				organizationId &&
				firstThisSession(`${organizationId}:requirement:${step}`)
			) {
				reportOnboardingRequirement(step, properties);
			}
		},
		[organizationId],
	);
	const groups = useMemo(
		() => (organizationId ? { $groups: { organization: organizationId } } : {}),
		[organizationId],
	);

	const githubAppInstalled = github.isLoading ? undefined : github.appInstalled;
	const hasAgentAccount = accounts.isError ? false : accounts.hasAccount;

	const lastEnvironment = useRef<RequirementState>({
		organizationId,
		met: hasEnvironment,
	});
	useEffect(() => {
		const previous = lastEnvironment.current;
		const current = { organizationId, met: hasEnvironment };
		const via = viaWhenMet({
			previous,
			current,
			onboardingIn: finishedIn.current,
			loadingAtStartIn: environmentLoadingAtStartIn.current,
		});
		if (via) report("environment", { via });
		if (
			hasEnvironment !== undefined ||
			previous.organizationId !== organizationId
		) {
			lastEnvironment.current = current;
		}
	}, [organizationId, hasEnvironment, report]);

	const onboardingOpenIn = open?.firstTime ? open.organizationId : null;
	const lastGitHub = useRef<RequirementState>({
		organizationId,
		met: githubAppInstalled,
	});
	useEffect(() => {
		const previous = lastGitHub.current;
		const current = { organizationId, met: githubAppInstalled };
		const via = viaWhenMet({
			previous,
			current,
			onboardingIn: onboardingOpenIn,
			loadingAtStartIn: null,
		});
		if (via) report("github", { via });
		if (
			githubAppInstalled !== undefined ||
			previous.organizationId !== organizationId
		) {
			lastGitHub.current = current;
		}
	}, [organizationId, githubAppInstalled, onboardingOpenIn, report]);

	const decide = useCallback(
		(agentId: string) => {
			const agent = accounts.agents.find(({ id }) => id === agentId);
			const isAgentReady =
				accounts.isError || !agent || isCloudAgentReady(agent)
					? true
					: accounts.hasAccount === undefined
						? undefined
						: false;
			return pickCloudOnboardingSteps({
				onboarded,
				githubAppInstalled,
				accountsFailed: accounts.isError && !agent?.builtIn,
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

	const check = useCallback(
		(agentId: string) => {
			const decision = decide(agentId);
			if (onboarded === false && decision.kind !== "loading") {
				if (hasEnvironment === undefined) {
					environmentLoadingAtStartIn.current = organizationId;
				}
				for (const step of alreadyMetRequirements({
					appInstalled: githubAppInstalled ?? false,
					hasAgentAccount: hasAgentAccount ?? false,
					hasEnvironment,
				})) {
					report(step, { via: "product" });
				}
			}
			const started = cloudOnboardingStarted(onboarded, decision);
			if (
				started &&
				organizationId &&
				firstThisSession(`${organizationId}:started`)
			) {
				track("cloud_onboarding_started", { ...started, ...groups });
			}
			return applyCloudOnboardingDecision(decision, {
				markOnboarded,
				openOnboarding: (steps) =>
					setOpen({
						steps,
						firstTime: onboarded === false,
						agentId,
						organizationId,
					}),
			});
		},
		[
			decide,
			onboarded,
			githubAppInstalled,
			hasAgentAccount,
			hasEnvironment,
			markOnboarded,
			organizationId,
			groups,
			report,
		],
	);

	const firstTime = open?.firstTime ?? false;
	const stepDone = useCallback(
		(step: CloudOnboardingStep) => {
			if (!firstTime) return;
			if (step === "github") report("github", { via: "onboarding" });
			else if (hasAgentAccount) report("agent", { via: "onboarding" });
		},
		[firstTime, hasAgentAccount, report],
	);
	const accountAdded = useCallback(
		({ agent, method }: AddedAgentAccount) => {
			if (firstTime) report("agent", { via: "onboarding", agent, method });
		},
		[firstTime, report],
	);
	const finish = useCallback(() => {
		if (open?.firstTime) finishedIn.current = open.organizationId;
		markOnboarded();
		setOpen(null);
	}, [open, markOnboarded]);
	const cancel = useCallback(
		(step: CloudOnboardingStep | null) => {
			if (open?.firstTime) {
				track("onboarding_skipped", {
					flow: "pro",
					step: step === "account" ? "agent" : step,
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
		isWaiting,
		missingSteps,
		agentLabel,
		steps: open?.steps ?? null,
		stepDone,
		accountAdded,
		finish,
		cancel,
	};
}
