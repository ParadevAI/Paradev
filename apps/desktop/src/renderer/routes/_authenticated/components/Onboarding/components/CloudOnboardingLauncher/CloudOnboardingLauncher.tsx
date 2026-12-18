import { useLingui } from "@lingui/react/macro";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { authClient } from "renderer/lib/auth-client";
import {
	CloudOnboardingModal,
	type CloudOnboardingScreen,
} from "renderer/routes/_authenticated/components/CloudOnboardingModal";
import { useCloudOnboardingGate } from "renderer/routes/_authenticated/hooks/useCloudOnboardingGate";
import { useDefaultCloudAgent } from "renderer/routes/_authenticated/hooks/useDefaultCloudAgent";
import { useCloudOnboardingStore } from "renderer/routes/_authenticated/stores/cloudOnboardingStore";
import {
	dismissCloudOnboarding,
	markFirstCloudTaskReached,
} from "renderer/routes/_authenticated/utils/cloudOnboardingChoices";
import { trackProOnboardingView } from "renderer/routes/_authenticated/utils/trackProOnboardingView";

/**
 * Opens cloud onboarding over the current page when the app asks for it. Only
 * finishing it moves the person, to the new workspace screen for their first task.
 */
export function CloudOnboardingLauncher() {
	const { t } = useLingui();
	const navigate = useNavigate();
	const organizationId = useActiveOrganizationId();
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id ?? null;
	const request = useCloudOnboardingStore((s) => s.request);
	const clearRequest = useCloudOnboardingStore((s) => s.clearRequest);
	const handOffFirstTask = useCloudOnboardingStore((s) => s.handOffFirstTask);
	const modalOpen = useCloudOnboardingStore((s) => s.open);
	const pending =
		request !== null &&
		request.organizationId === organizationId &&
		request.userId === userId;
	const active = pending || modalOpen;
	const agentId = useDefaultCloudAgent({ enabled: active });
	const onboarding = useCloudOnboardingGate({
		enabled: active,
		organizationId,
		forLaunch: true,
	});
	const [showedGitHub, setShowedGitHub] = useState(false);

	useEffect(() => {
		if (!request) return;
		if (!pending) {
			clearRequest();
			return;
		}
		if (!agentId) return;
		const next = onboarding.openOnLaunch(agentId, request.trigger);
		if (next === "wait") return;
		if (next === "none" && request.trigger === "checklist") {
			toast(t({ message: "Cloud is already set up." }));
		}
		setShowedGitHub(false);
		clearRequest();
	}, [request, pending, agentId, onboarding.openOnLaunch, clearRequest, t]);

	const handleStepShown = useCallback(
		(step: CloudOnboardingScreen) => {
			if (step === "github") setShowedGitHub(true);
			onboarding.stepShown(step);
		},
		[onboarding.stepShown],
	);

	const startFirstTask = () => {
		onboarding.finish();
		markFirstCloudTaskReached(userId);
		trackProOnboardingView("start", organizationId);
		if (userId && organizationId) {
			handOffFirstTask({ userId, organizationId, showedGitHub });
		}
		void navigate({ to: "/new-workspace" });
	};

	if (!onboarding.steps || !onboarding.openAgentId || !organizationId) {
		return null;
	}
	return (
		<CloudOnboardingModal
			agentId={onboarding.openAgentId}
			fromLaunch
			onAccountAdded={onboarding.accountAdded}
			onCancel={(step) => onboarding.cancel(step)}
			onSkip={(step) => {
				dismissCloudOnboarding(userId);
				onboarding.cancel(step, { dontShowAgain: true });
			}}
			onFinished={startFirstTask}
			onStepDone={onboarding.stepDone}
			onStepShown={handleStepShown}
			organizationId={organizationId}
			steps={onboarding.steps}
		/>
	);
}
