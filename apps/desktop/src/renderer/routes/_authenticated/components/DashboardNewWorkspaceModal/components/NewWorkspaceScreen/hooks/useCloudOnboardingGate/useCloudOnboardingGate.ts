import { useCallback, useMemo, useState } from "react";
import { useCloudOnboarded } from "renderer/hooks/useCloudOnboarded";
import {
	isCloudAgentReady,
	useCloudAccountAgents,
} from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import type { CloudOnboardingStep } from "../../components/CloudOnboardingModal";
import { applyCloudOnboardingDecision } from "./utils/applyCloudOnboardingDecision";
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
	const [steps, setSteps] = useState<CloudOnboardingStep[] | null>(null);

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
			return applyCloudOnboardingDecision(
				pickCloudOnboardingSteps({
					onboarded,
					github: githubState,
					hasAgentAccount,
					isAgentReady,
				}),
				{ markOnboarded, openOnboarding: setSteps },
			);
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

	const finish = useCallback(() => {
		markOnboarded();
		setSteps(null);
	}, [markOnboarded]);
	const cancel = useCallback(() => setSteps(null), []);

	return { check, steps, finish, cancel };
}
