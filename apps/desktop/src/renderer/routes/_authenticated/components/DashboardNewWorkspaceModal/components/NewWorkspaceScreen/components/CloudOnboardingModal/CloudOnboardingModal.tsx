import { useState } from "react";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { AgentAccountStep } from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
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
}

export function CloudOnboardingModal({
	agentId,
	organizationId,
	steps,
	onCancel,
	onStepDone,
	onAccountAdded,
	onFinished,
}: CloudOnboardingModalProps) {
	const [stepIndex, setStepIndex] = useState(0);
	const step = steps[stepIndex] ?? null;
	const github = useGitHubConnection(organizationId, step === "github");

	const next = () => {
		if (step) onStepDone(step);
		if (stepIndex + 1 < steps.length) setStepIndex(stepIndex + 1);
		else onFinished();
	};

	return (
		<CloudOnboardingDialog
			currentStep={step}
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
				/>
			)}
			{step === "account" && (
				<AgentAccountStep
					agentId={agentId}
					onAccountAdded={onAccountAdded}
					onContinue={next}
					standalone={steps.length === 1}
				/>
			)}
		</CloudOnboardingDialog>
	);
}
