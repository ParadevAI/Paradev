import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";

interface WaysOutProps {
	/** Null when no agent can run without an account. */
	builtInAgentLabel: string | null;
	/** False on a form that only saves an account for another agent. */
	sendsOnFinish?: boolean;
	onRunOnThisComputer: () => void;
	onUseBuiltInAgent: () => void;
}

export function WaysOut({
	builtInAgentLabel,
	sendsOnFinish = true,
	onRunOnThisComputer,
	onUseBuiltInAgent,
}: WaysOutProps) {
	return (
		<div className="flex flex-col gap-1 border-t border-border/70 px-5 py-2.5 text-xs text-muted-foreground">
			{sendsOnFinish && (
				<span>
					<Trans>Your prompt is sent when you finish.</Trans>
				</span>
			)}
			<div className="-ml-2 flex flex-wrap items-center gap-1">
				<Button
					className="px-2"
					onClick={onRunOnThisComputer}
					size="xs"
					variant="ghost"
				>
					<Trans>Run on this computer</Trans>
				</Button>
				{builtInAgentLabel && (
					<Button
						className="px-2"
						onClick={onUseBuiltInAgent}
						size="xs"
						variant="ghost"
					>
						<Trans>Use {builtInAgentLabel} and send</Trans>
					</Button>
				)}
			</div>
		</div>
	);
}
