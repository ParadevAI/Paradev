import { useCallback, useMemo, useState } from "react";
import { useCloudOnboarded } from "renderer/hooks/useCloudOnboarded";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import type { CloudOnboardingStep } from "../../components/CloudOnboardingModal";
import { useCloudAccountAgents } from "../useCloudAccountAgents";
import { applyCloudOnboardingDecision } from "./utils/applyCloudOnboardingDecision";
import { pickCloudOnboardingSteps } from "./utils/pickCloudOnboardingSteps";

/**
 * Holds a cloud send until the person finished onboarding: decides the steps
 * still missing and keeps the steps of the open modal.
 */
export function useCloudOnboardingGate({
	enabled,
	organizationId,
	hasStartableEnvironment,
}: {
	enabled: boolean;
	organizationId: string | null;
	/** Undefined while environments load; false when they failed to load. */
	hasStartableEnvironment: boolean | undefined;
}) {
	const { onboarded, markOnboarded } = useCloudOnboarded({ enabled });
	const checking = enabled && onboarded === false && !!organizationId;
	const github = useGitHubConnection(organizationId ?? "", checking);
	const accounts = useCloudAccountAgents({ enabled: checking });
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
		() =>
			applyCloudOnboardingDecision(
				pickCloudOnboardingSteps({
					onboarded,
					github: githubState,
					hasStartableEnvironment,
					hasAgentAccount,
				}),
				{ markOnboarded, openOnboarding: setSteps },
			),
		[
			onboarded,
			githubState,
			hasStartableEnvironment,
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
