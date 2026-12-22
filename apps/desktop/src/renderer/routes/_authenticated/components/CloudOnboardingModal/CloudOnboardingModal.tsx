import { useEffect, useState } from "react";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { AgentAccountStep } from "./components/AgentAccountStep";
import { CloudOnboardingDialog } from "./components/CloudOnboardingDialog";
import { WelcomeStep } from "./components/WelcomeStep";
import type {
	AddedAgentAccount,
	CloudOnboardingScreen,
	CloudOnboardingStep,
} from "./types";

interface CloudOnboardingModalProps {
	/** The agent picked for a held send; it must be set up to continue. Not used with `fromLaunch`. */
	agentId: string;
	organizationId: string;
	steps: readonly CloudOnboardingStep[];
	/** Closed without finishing: nothing is sent and onboarding is not done. */
	onCancel: (step: CloudOnboardingScreen | null) => void;
	onStepDone: (step: CloudOnboardingStep) => void;
	onAccountAdded: (account: AddedAgentAccount) => void;
	onFinished: () => void;
	onStepShown?: (step: CloudOnboardingScreen) => void;
	/** Opened by the app on start or upgrade rather than holding a send; starts on a welcome screen. */
	fromLaunch?: boolean;
	/** Shown beside Continue when the app opened onboarding on its own. */
	onSkip?: (step: CloudOnboardingScreen | null) => void;
}

export function CloudOnboardingModal({
	agentId,
	organizationId,
	steps,
	onCancel,
	onStepDone,
	onAccountAdded,
	onFinished,
	onStepShown,
	fromLaunch = false,
	onSkip,
}: CloudOnboardingModalProps) {
	const [showWelcome, setShowWelcome] = useState(fromLaunch);
	const [stepIndex, setStepIndex] = useState(0);
	const step = showWelcome ? null : (steps[stepIndex] ?? null);
	const screen: CloudOnboardingScreen | null = showWelcome ? "welcome" : step;
	useEffect(() => {
		if (screen) onStepShown?.(screen);
	}, [screen, onStepShown]);
	const github = useGitHubConnection(organizationId, step === "github");

	const skip = fromLaunch && onSkip ? () => onSkip(screen) : undefined;

	const next = () => {
		if (step) onStepDone(step);
		if (stepIndex + 1 < steps.length) setStepIndex(stepIndex + 1);
		else onFinished();
	};

	return (
		<CloudOnboardingDialog
			currentStep={step}
			onClose={() => onCancel(screen)}
			steps={steps}
		>
			{showWelcome && (
				<WelcomeStep onGetStarted={() => setShowWelcome(false)} onSkip={skip} />
			)}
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
					agentId={fromLaunch ? null : agentId}
					onAccountAdded={onAccountAdded}
					onContinue={next}
					onSkip={skip}
				/>
			)}
		</CloudOnboardingDialog>
	);
}
