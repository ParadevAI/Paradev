import { useEffect, useState } from "react";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import { useCloudAccountAgents } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { AgentAccountStep } from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import { WaysOut } from "./components/WaysOut";
import type { AddedAgentAccount, CloudOnboardingStep } from "./types";

interface CloudOnboardingModalProps {
	/** The agent picked for the send; it must be set up to continue. */
	agentId: string;
	organizationId: string;
	/** Only the steps still to do, in order. */
	steps: readonly CloudOnboardingStep[];
	/** Closed without finishing: nothing is sent and onboarding is not done. */
	onCancel: (step: CloudOnboardingStep | null) => void;
	onStepDone: (step: CloudOnboardingStep) => void;
	onAccountAdded: (account: AddedAgentAccount) => void;
	onFinished: () => void;
	onRunOnThisComputer: (step: CloudOnboardingStep | null) => void;
	onUseAgent: (agentId: string) => void;
	onStepShown?: (step: CloudOnboardingStep) => void;
	/** Opened by the app on start or upgrade rather than holding a send. */
	fromLaunch?: boolean;
	/** Shown beside Continue when the app opened onboarding on its own. */
	onSkip?: (step: CloudOnboardingStep | null) => void;
}

export function CloudOnboardingModal({
	agentId,
	organizationId,
	steps,
	onCancel,
	onStepDone,
	onAccountAdded,
	onFinished,
	onRunOnThisComputer,
	onUseAgent,
	onStepShown,
	fromLaunch = false,
	onSkip,
}: CloudOnboardingModalProps) {
	const [stepIndex, setStepIndex] = useState(0);
	const step = steps[stepIndex] ?? null;
	useEffect(() => {
		if (step) onStepShown?.(step);
	}, [step, onStepShown]);
	const github = useGitHubConnection(organizationId, step === "github");
	const { agents } = useCloudAccountAgents();
	const builtInAgent =
		step === "account" ? agents.find((agent) => agent.builtIn) : undefined;

	const skip = fromLaunch && onSkip ? () => onSkip(step) : undefined;

	const next = () => {
		if (step) onStepDone(step);
		if (stepIndex + 1 < steps.length) setStepIndex(stepIndex + 1);
		else onFinished();
	};

	return (
		<CloudOnboardingDialog
			currentStep={step}
			footer={
				fromLaunch ? null : (
					<WaysOut
						builtInAgentLabel={builtInAgent?.label ?? null}
						onRunOnThisComputer={() => onRunOnThisComputer(step)}
						onUseBuiltInAgent={() =>
							builtInAgent && onUseAgent(builtInAgent.id)
						}
					/>
				)
			}
			onClose={() => onCancel(step)}
			steps={steps}
		>
			{step === "github" && (
				<ConnectGitHubStep
					accountAvailable={github.accountAvailable}
					accountLogin={github.accountLogin}
					appAccountLogin={github.activeInstallation?.accountLogin ?? null}
					isLoading={github.isLoading}
					onContinue={next}
					onSkip={skip}
				/>
			)}
			{step === "account" && (
				<AgentAccountStep
					agentId={agentId}
					onAccountAdded={onAccountAdded}
					onContinue={next}
					onSkip={skip}
				/>
			)}
		</CloudOnboardingDialog>
	);
}
