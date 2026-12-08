import { useState } from "react";
import { useGitHubConnection } from "../../hooks/useGitHubConnection";
import { AgentAccountStep } from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import { ConnectGitHubStep } from "./components/ConnectGitHubStep";
import type { CloudOnboardingStep } from "./types";
import { openGitHubIntegration } from "./utils/openGitHubIntegration";

interface CloudOnboardingModalProps {
	/** The agent picked for the send; it must be set up to continue. */
	agentId: string;
	organizationId: string;
	/** Only the steps still to do, in order. */
	steps: readonly CloudOnboardingStep[];
	/** Closed without finishing: nothing is sent and onboarding is not done. */
	onCancel: () => void;
	onFinished: () => void;
}

export function CloudOnboardingModal({
	agentId,
	organizationId,
	steps,
	onCancel,
	onFinished,
}: CloudOnboardingModalProps) {
	const [stepIndex, setStepIndex] = useState(0);
	const step = steps[stepIndex] ?? null;
	const github = useGitHubConnection(organizationId, step === "github");

	const next = () => {
		if (stepIndex + 1 < steps.length) setStepIndex(stepIndex + 1);
		else onFinished();
	};

	return (
		<CloudOnboardingDialog currentStep={step} onClose={onCancel} steps={steps}>
			{step === "github" && (
				<ConnectGitHubStep
					accountAvailable={github.accountAvailable}
					accountLogin={github.accountLogin}
					appAccountLogin={github.activeInstallation?.accountLogin ?? null}
					isLoading={github.isLoading}
					onContinue={next}
					onInstallApp={openGitHubIntegration}
				/>
			)}
			{step === "account" && (
				<AgentAccountStep
					agentId={agentId}
					onContinue={next}
					standalone={steps.length === 1}
				/>
			)}
		</CloudOnboardingDialog>
	);
}
