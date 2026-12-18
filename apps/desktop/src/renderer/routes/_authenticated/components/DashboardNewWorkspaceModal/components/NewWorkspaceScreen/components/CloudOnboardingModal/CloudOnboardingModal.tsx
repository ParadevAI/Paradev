import { useState } from "react";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import { useCloudAccountAgents } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { AgentAccountStep } from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import { WaysOut } from "./components/WaysOut";
import { useAdvanceWhenMet } from "./hooks/useAdvanceWhenMet";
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
	/** How long the GitHub step shows "Connected" before it moves on. */
	advanceDelayMs?: number;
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
	advanceDelayMs = 900,
}: CloudOnboardingModalProps) {
	const [stepIndex, setStepIndex] = useState(0);
	const [openAgentId, setOpenAgentId] = useState<string | null>(null);
	const step = steps[stepIndex] ?? null;
	const github = useGitHubConnection(organizationId, step === "github");
	const { agents } = useCloudAccountAgents();
	const builtInAgent =
		step === "account" ? agents.find((agent) => agent.builtIn) : undefined;

	const next = () => {
		if (step) onStepDone(step);
		if (stepIndex + 1 < steps.length) setStepIndex(stepIndex + 1);
		else onFinished();
	};

	useAdvanceWhenMet({
		met:
			step !== "github" || github.isLoading ? undefined : github.appInstalled,
		delayMs: advanceDelayMs,
		onAdvance: next,
	});

	return (
		<CloudOnboardingDialog
			currentStep={step}
			footer={
				<WaysOut
					builtInAgentLabel={builtInAgent?.label ?? null}
					onRunOnThisComputer={() => onRunOnThisComputer(step)}
					sendsOnFinish={
						step !== "account" ||
						openAgentId === null ||
						openAgentId === agentId
					}
					onUseBuiltInAgent={() => builtInAgent && onUseAgent(builtInAgent.id)}
				/>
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
				/>
			)}
			{step === "account" && (
				<AgentAccountStep
					agentId={agentId}
					onAccountAdded={onAccountAdded}
					onContinue={next}
					onOpenAgentChange={setOpenAgentId}
				/>
			)}
		</CloudOnboardingDialog>
	);
}
