import { Trans } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { Fragment, type ReactNode } from "react";
import { LuCheck } from "react-icons/lu";
import type { CloudOnboardingStep } from "../../../../types";

const STEP_LABELS: Record<CloudOnboardingStep, ReactNode> = {
	github: <Trans>Connect GitHub</Trans>,
	environment: <Trans>Pick a repository</Trans>,
	account: <Trans>Add accounts</Trans>,
};

interface StepIndicatorProps {
	steps: readonly CloudOnboardingStep[];
	currentStep: CloudOnboardingStep;
}

export function StepIndicator({ steps, currentStep }: StepIndicatorProps) {
	const currentIndex = steps.indexOf(currentStep);
	return (
		<ol className="flex items-center gap-2">
			{steps.map((step, index) => {
				const done = index < currentIndex;
				const active = index === currentIndex;
				return (
					<Fragment key={step}>
						{index > 0 && (
							<li
								aria-hidden
								className={cn(
									"h-px min-w-3 flex-1",
									done || active ? "bg-foreground/40" : "bg-border",
								)}
							/>
						)}
						<li
							aria-current={active ? "step" : undefined}
							className={cn(
								"flex shrink-0 items-center gap-1.5 text-xs",
								active ? "text-foreground" : "text-muted-foreground",
							)}
						>
							<span
								className={cn(
									"flex size-5 items-center justify-center rounded-full border text-[11px] tabular-nums",
									done && "border-transparent bg-green-500/15 text-green-500",
									active && "border-foreground bg-foreground text-background",
									!done && !active && "border-border",
								)}
							>
								{done ? <LuCheck className="size-3" /> : index + 1}
							</span>
							{STEP_LABELS[step]}
						</li>
					</Fragment>
				);
			})}
		</ol>
	);
}
