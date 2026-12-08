import { useCallback, useMemo, useState } from "react";
import { useCloudOnboarded } from "renderer/hooks/useCloudOnboarded";
import { track } from "renderer/lib/analytics";
import {
	isCloudAgentReady,
	useCloudAccountAgents,
} from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import type { CloudOnboardingStep } from "../../components/CloudOnboardingModal";
import { applyCloudOnboardingDecision } from "./utils/applyCloudOnboardingDecision";
import { cloudOnboardingStarted } from "./utils/cloudOnboardingStarted";
import { pickCloudOnboardingSteps } from "./utils/pickCloudOnboardingSteps";

/**
 * Holds a cloud send until the person finished onboarding and the picked agent
 * is set up. Keeps the steps of the open modal.
 */
export function useCloudOnboardingGate({
	enabled,
	organizationId,
}: {
	enabled: boolean;
	organizationId: string | null;
}) {
	const { onboarded, markOnboarded } = useCloudOnboarded({ enabled });
	const checking = enabled && onboarded === false && !!organizationId;
	const github = useGitHubConnection(organizationId ?? "", checking);
	const accounts = useCloudAccountAgents({ enabled });
	const [open, setOpen] = useState<{
		steps: CloudOnboardingStep[];
		firstTime: boolean;
	} | null>(null);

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
			if (started) track("cloud_onboarding_started", started);
			return applyCloudOnboardingDecision(decision, {
				markOnboarded: () => {
					track("cloud_onboarding_completed");
					markOnboarded();
				},
				openOnboarding: (steps) =>
					setOpen({ steps, firstTime: onboarded === false }),
			});
		},
		[
			accounts.agents,
			accounts.hasAccount,
			accounts.isError,
			onboarded,
			githubState,
			hasAgentAccount,
			markOnboarded,
		],
	);

	const firstTime = open?.firstTime ?? false;
	const finish = useCallback(() => {
		if (firstTime) track("cloud_onboarding_completed");
		markOnboarded();
		setOpen(null);
	}, [firstTime, markOnboarded]);
	const cancel = useCallback(
		(step: CloudOnboardingStep | null) => {
			if (firstTime) track("cloud_onboarding_dismissed", { step });
			setOpen(null);
		},
		[firstTime],
	);

	return { check, steps: open?.steps ?? null, finish, cancel };
}
