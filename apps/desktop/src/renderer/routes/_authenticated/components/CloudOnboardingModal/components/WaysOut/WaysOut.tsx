import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";

interface WaysOutProps {
	/** Null when no agent can run without an account. */
	builtInAgentLabel: string | null;
	onRunOnThisComputer: () => void;
	onUseBuiltInAgent: () => void;
}

export function WaysOut({
	builtInAgentLabel,
	onRunOnThisComputer,
	onUseBuiltInAgent,
}: WaysOutProps) {
	return (
		<div className="flex flex-col gap-1 border-t border-border/70 px-5 py-2.5 text-xs text-muted-foreground">
			<span>
				<Trans>Your prompt is sent when you finish.</Trans>
			</span>
			<div className="-ml-2 flex flex-wrap items-center gap-1">
				<Button
					className="h-7 px-2 text-xs"
					onClick={onRunOnThisComputer}
					size="sm"
					variant="ghost"
				>
					<Trans>Run on this computer</Trans>
				</Button>
				{builtInAgentLabel && (
					<Button
						className="h-7 px-2 text-xs"
						onClick={onUseBuiltInAgent}
						size="sm"
						variant="ghost"
					>
						<Trans>Use {builtInAgentLabel} instead</Trans>
					</Button>
				)}
			</div>
		</div>
	);
}
