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
import { pickCloudOnboardingSteps } from "./utils/pickCloudOnboardingSteps";
import { reportOnboardingRequirement } from "./utils/reportOnboardingRequirement";

function requirementOf(step: CloudOnboardingStep): OnboardingRequirement {
	return step === "account" ? "agent" : "github";
}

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
	} | null>(null);
	const reported = useRef(new Set<OnboardingRequirement>());
	const onboardingSeen = useRef(false);

	const report = useCallback(
		(
			step: OnboardingRequirement,
			properties: Parameters<typeof reportOnboardingRequirement>[1],
		) => {
			if (reported.current.has(step)) return;
			reported.current.add(step);
			reportOnboardingRequirement(step, properties);
		},
		[],
	);
	const groups = useMemo(
		() => (organizationId ? { $groups: { organization: organizationId } } : {}),
		[organizationId],
	);

	const { isLoading, appInstalled, accountConnected, accountAvailable } =
		github;
	const githubState = useMemo(
		() =>
			isLoading
				? undefined
				: { appInstalled, accountConnected, accountAvailable },
		[isLoading, appInstalled, accountConnected, accountAvailable],
	);
	const hasAgentAccount = accounts.isError ? false : accounts.hasAccount;

	const hadEnvironment = useRef(hasEnvironment);
	useEffect(() => {
		if (hadEnvironment.current === false && hasEnvironment) {
			report("environment", {
				via: onboardingSeen.current ? "onboarding" : "product",
			});
		}
		if (hasEnvironment !== undefined) hadEnvironment.current = hasEnvironment;
	}, [hasEnvironment, report]);

	const check = useCallback(
		(agentId: string) => {
			const agent = accounts.agents.find(({ id }) => id === agentId);
			const isAgentReady =
				accounts.isError || !agent || isCloudAgentReady(agent)
					? true
					: accounts.hasAccount === undefined
						? undefined
						: false;
			const decision = pickCloudOnboardingSteps({
				onboarded,
				github: githubState,
				hasAgentAccount,
				isAgentReady,
			});
			const started = cloudOnboardingStarted(onboarded, decision);
			if (started) {
				onboardingSeen.current = true;
				track("cloud_onboarding_started", { ...started, ...groups });
				for (const step of alreadyMetRequirements({
					appInstalled: githubState?.appInstalled ?? false,
					hasAgentAccount: hasAgentAccount ?? false,
					hasEnvironment,
				})) {
					report(step, { via: "product" });
				}
			}
			return applyCloudOnboardingDecision(decision, {
				markOnboarded,
				openOnboarding: (steps) =>
					setOpen({ steps, firstTime: onboarded === false, agentId }),
			});
		},
		[
			accounts.agents,
			accounts.hasAccount,
			accounts.isError,
			onboarded,
			githubState,
			hasAgentAccount,
			hasEnvironment,
			markOnboarded,
			groups,
			report,
		],
	);

	const firstTime = open?.firstTime ?? false;
	const stepDone = useCallback(
		(step: CloudOnboardingStep) => {
			if (firstTime) report(requirementOf(step), { via: "onboarding" });
		},
		[firstTime, report],
	);
	const accountAdded = useCallback(
		({ agent, method }: AddedAgentAccount) => {
			if (firstTime) report("agent", { via: "onboarding", agent, method });
		},
		[firstTime, report],
	);
	const finish = useCallback(() => {
		markOnboarded();
		setOpen(null);
	}, [markOnboarded]);
	const cancel = useCallback(
		(step: CloudOnboardingStep | null) => {
			if (open?.firstTime) {
				track("onboarding_skipped", {
					flow: "pro",
					step: step && requirementOf(step),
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
		steps: open?.steps ?? null,
		stepDone,
		accountAdded,
		finish,
		cancel,
	};
}
