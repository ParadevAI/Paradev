import { Trans, useLingui } from "@lingui/react/macro";
import { formatPercent } from "@superset/i18n/format";
import { Button } from "@superset/ui/button";
import { Progress } from "@superset/ui/progress";
import { Spinner } from "@superset/ui/spinner";
import type { ReactNode } from "react";
import { LuArrowUpRight } from "react-icons/lu";
import { StepError } from "renderer/routes/_authenticated/components/StepError";
import { useToolInstallFailure } from "./hooks/useToolInstallFailure";
import type { ToolInstallState } from "./hooks/useToolInstallState";

export interface ToolInstallProgressProps {
	state: ToolInstallState;
	/** The tool's name, e.g. "GitHub CLI". */
	name: string;
	/** Who signs and serves it, e.g. "GitHub". */
	vendor: string;
	manualInstall: { label: ReactNode; url: string };
	onRetry: () => void;
	/** Resolves true when the tool is now installed, e.g. by the user. */
	onCheckAgain: () => Promise<boolean>;
	/** Stops the install. Leaving the screen does not. */
	onCancel: () => void;
}

/** An install's progress, or why it failed with a way to do it by hand. */
export function ToolInstallProgress({
	state,
	name,
	vendor,
	manualInstall,
	onRetry,
	onCheckAgain,
	onCancel,
}: ToolInstallProgressProps) {
	const { t } = useLingui();
	const { message, checking, stillMissing, checkAgain } = useToolInstallFailure(
		name,
		vendor,
		onCheckAgain,
	);
	if (state.stage === "failed") {
		return (
			<div className="flex flex-col gap-2">
				<StepError
					message={message(state.reason)}
					onRetry={onRetry}
					fallback={
						<>
							<Button
								type="button"
								size="sm"
								variant="ghost"
								onClick={() =>
									window.open(
										manualInstall.url,
										"_blank",
										"noopener,noreferrer",
									)
								}
							>
								{manualInstall.label}
								<LuArrowUpRight className="size-3" />
							</Button>
							<Button
								type="button"
								size="sm"
								variant="ghost"
								disabled={checking}
								onClick={() => void checkAgain()}
							>
								<Trans>Check again</Trans>
							</Button>
						</>
					}
				/>
				<p className="text-xs text-muted-foreground">
					{stillMissing ? (
						<Trans>Paradev still can't find {name}.</Trans>
					) : (
						<Trans>Installed it another way? Click Check again.</Trans>
					)}
				</p>
			</div>
		);
	}

	const label =
		state.stage === "verifying"
			? t`Checking the download…`
			: state.stage === "installing"
				? t`Installing…`
				: t`Downloading ${name}…`;
	const fraction = state.stage === "downloading" ? state.fraction : null;

	return (
		<div className="flex flex-col gap-3 py-1">
			<div className="flex items-center gap-2.5 text-sm text-muted-foreground">
				<Spinner className="size-3.5 shrink-0" />
				<span>{label}</span>
				<span className="ml-auto flex items-center gap-2">
					{fraction !== null && (
						<span className="tabular-nums">
							{formatPercent(fraction, { maximumFractionDigits: 0 })}
						</span>
					)}
					<Button type="button" size="sm" variant="ghost" onClick={onCancel}>
						<Trans>Cancel</Trans>
					</Button>
				</span>
			</div>
			<Progress
				value={
					fraction !== null
						? fraction * 100
						: state.stage === "starting"
							? 0
							: 100
				}
			/>
		</div>
	);
}
