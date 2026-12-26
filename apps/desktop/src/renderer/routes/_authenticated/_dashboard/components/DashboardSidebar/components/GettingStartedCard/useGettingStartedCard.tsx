import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { GATED_FEATURES, usePaywall } from "renderer/components/Paywall";
import type { SidebarCardEntry } from "renderer/components/SidebarCardSlot/types";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { useCloudOnboardingStore } from "renderer/routes/_authenticated/stores/cloudOnboardingStore";
import { useGettingStartedStore } from "renderer/stores/getting-started";
import { GettingStartedChecklist } from "./components/GettingStartedChecklist";
import { GETTING_STARTED_STEPS } from "./constants";

export function useGettingStartedCard(): SidebarCardEntry | null {
	const { t } = useLingui();
	const { tried, dismissed, dismiss, hasCompleted, complete } =
		useGettingStartedStore();
	const navigate = useNavigate();
	const { gateFeature, hasAccess, isReady } = usePaywall();
	const visible =
		!dismissed && isReady && hasAccess(GATED_FEATURES.REMOTE_ACCESS);
	const { data: remoteEnabled } =
		electronTrpc.settings.getExposeHostServiceViaRelay.useQuery(undefined, {
			enabled: visible,
		});
	const { data: automations } = cloudTrpc.automation.list.useQuery(undefined, {
		enabled: visible,
	});
	const { data: githubUser } = cloudTrpc.githubUser.get.useQuery(undefined, {
		enabled: visible,
	});
	const { data: settings } = cloudTrpc.userSettings.get.useQuery(undefined, {
		enabled: visible,
	});
	const organizationId = useActiveOrganizationId();
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id ?? null;
	const requestOnboarding = useCloudOnboardingStore((s) => s.requestOpen);
	const githubDone =
		!!githubUser && (!!githubUser.connection || githubUser.available === false);
	const completed =
		(tried & 1) |
		(remoteEnabled ? 2 : 0) |
		(automations?.length ? 4 : 0) |
		(githubDone ? 8 : 0) |
		(settings?.cloudOnboarded ? 16 : 0);
	const allCompleted = GETTING_STARTED_STEPS.every(
		(step) => (completed & (1 << step.progressIndex)) !== 0,
	);
	const shouldComplete = visible && allCompleted && !hasCompleted;
	useEffect(() => {
		if (shouldComplete) complete();
	}, [shouldComplete, complete]);
	if (!visible || shouldComplete) return null;
	return {
		id: "pro-getting-started",
		title: t({ message: "Get the best out of Pro" }),
		onDismiss: dismiss,
		children: (
			<GettingStartedChecklist
				completed={completed}
				steps={GETTING_STARTED_STEPS}
				onStart={(index) => {
					const step = GETTING_STARTED_STEPS[index];
					if (!step) return;
					gateFeature(step.feature, () => {
						if ("to" in step) return navigate({ to: step.to });
						if (organizationId && userId) {
							requestOnboarding({
								userId,
								organizationId,
								trigger: "checklist",
							});
						}
					});
				}}
			/>
		),
	};
}
