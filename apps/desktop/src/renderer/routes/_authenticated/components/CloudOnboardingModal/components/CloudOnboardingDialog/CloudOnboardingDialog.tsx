import { Trans } from "@lingui/react/macro";
import { recordingUnmaskProps } from "@superset/shared/posthog-privacy";
import { Dialog, DialogContent } from "@superset/ui/dialog";
import type { ReactNode } from "react";
import type { CloudOnboardingStep } from "../../types";
import { StepIndicator } from "./components/StepIndicator";

interface CloudOnboardingDialogProps {
	onClose: () => void;
	/** Steps opened by the app include the ones already done. */
	steps: readonly CloudOnboardingStep[];
	currentStep: CloudOnboardingStep | null;
	children: ReactNode;
	footer?: ReactNode;
}

export function CloudOnboardingDialog({
	onClose,
	steps,
	currentStep,
	children,
	footer = null,
}: CloudOnboardingDialogProps) {
	return (
		<Dialog
			modal
			onOpenChange={(open) => {
				if (!open) onClose();
			}}
			open
		>
			<DialogContent
				{...recordingUnmaskProps}
				className="top-[12vh] flex translate-y-0 flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[480px]"
			>
				{steps.length > 1 && currentStep && (
					<div className="flex flex-col gap-3 border-b border-border/70 bg-muted/20 px-5 pt-4 pb-3">
						<span className="text-xs font-medium text-muted-foreground">
							<Trans>Get started with cloud</Trans>
						</span>
						<StepIndicator currentStep={currentStep} steps={steps} />
					</div>
				)}
				{children}
				{footer}
			</DialogContent>
		</Dialog>
	);
}
