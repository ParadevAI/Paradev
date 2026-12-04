import { useState } from "react";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import type { EnvironmentProject } from "renderer/routes/_authenticated/hooks/useCreateEnvironment";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { openGitHubIntegration } from "renderer/routes/_authenticated/utils/openGitHubIntegration";
import { AgentAccountStep } from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import { EnvironmentStep } from "./components/EnvironmentStep";
import type { CloudOnboardingStep } from "./types";

interface CloudOnboardingModalProps {
	organizationId: string;
	/** Only the steps still to do, in order. */
	steps: readonly CloudOnboardingStep[];
	/** Linked to an environment made here when it opens on the project's repository. */
	project: EnvironmentProject | null;
	/** Closed without finishing: nothing is sent and onboarding is not done. */
	onCancel: () => void;
	onFinished: (environmentId: string | null) => void;
}

export function CloudOnboardingModal({
	organizationId,
	steps,
	project,
	onCancel,
	onFinished,
}: CloudOnboardingModalProps) {
	const [stepIndex, setStepIndex] = useState(0);
	const [environmentId, setEnvironmentId] = useState<string | null>(null);
	const step = steps[stepIndex] ?? null;
	const github = useGitHubConnection(
		organizationId,
		step === "github" || step === "environment",
	);

	const next = (createdEnvironmentId = environmentId) => {
		if (stepIndex + 1 < steps.length) {
			setStepIndex(stepIndex + 1);
			return;
		}
		onFinished(createdEnvironmentId);
	};

	return (
		<CloudOnboardingDialog currentStep={step} onClose={onCancel} steps={steps}>
			{step === "github" && (
				<ConnectGitHubStep
					accountAvailable={github.accountAvailable}
					accountLogin={github.accountLogin}
					appAccountLogin={github.activeInstallation?.accountLogin ?? null}
					isLoading={github.isLoading}
					onContinue={() => next()}
					onInstallApp={openGitHubIntegration}
				/>
			)}
			{step === "environment" && (
				<EnvironmentStep
					accountLogin={github.accountLogin}
					installation={github.activeInstallation}
					onCreated={(createdId) => {
						setEnvironmentId(createdId);
						next(createdId);
					}}
					onLeave={onCancel}
					organizationId={organizationId}
					project={project}
				/>
			)}
			{step === "account" && (
				<AgentAccountStep
					onContinue={() => next()}
					standalone={steps.length === 1}
				/>
			)}
		</CloudOnboardingDialog>
	);
}
