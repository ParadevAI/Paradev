import { Trans } from "@lingui/react/macro";
import { recordingUnmaskProps } from "@superset/shared/posthog-privacy";
import { LuInfo } from "react-icons/lu";
import type { CloudOnboardingStep } from "renderer/routes/_authenticated/components/CloudOnboardingModal";

interface CloudSetupHintProps {
	steps: readonly CloudOnboardingStep[];
	agentLabel: string;
}

export function CloudSetupHint({ steps, agentLabel }: CloudSetupHintProps) {
	const needsGitHub = steps.includes("github");
	const needsAccount = steps.includes("account");
	return (
		<p
			{...recordingUnmaskProps}
			className="flex items-center gap-2 text-xs text-muted-foreground"
		>
			<LuInfo className="size-3.5 shrink-0" />
			<span>
				{needsGitHub && needsAccount ? (
					<Trans>
						Before the first cloud run, install the Paradev GitHub App and add
						an account for {agentLabel}.
					</Trans>
				) : needsGitHub ? (
					<Trans>
						Before the first cloud run, install the Paradev GitHub App.
					</Trans>
				) : (
					<Trans>
						{agentLabel} needs an account before it can run in the cloud.
					</Trans>
				)}
			</span>
		</p>
	);
}
