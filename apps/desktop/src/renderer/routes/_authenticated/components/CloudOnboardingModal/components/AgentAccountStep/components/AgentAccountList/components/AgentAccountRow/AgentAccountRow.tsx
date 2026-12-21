import { Trans } from "@lingui/react/macro";
import { recordingMaskProps } from "@superset/shared/posthog-privacy";
import { LuCheck, LuChevronRight } from "react-icons/lu";
import { AgentIcon } from "renderer/components/AgentIcon";
import type { CloudAccountAgent } from "../../../../types";

interface AgentAccountRowProps {
	agent: CloudAccountAgent;
	onOpen: () => void;
}

export function AgentAccountRow({ agent, onOpen }: AgentAccountRowProps) {
	const added = agent.builtIn || agent.cloudAccountLabel !== null;
	return (
		<button
			className="flex w-full items-center gap-3 px-3 py-3 text-left enabled:hover:bg-accent/40"
			disabled={agent.builtIn}
			onClick={onOpen}
			type="button"
		>
			<span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-background">
				<AgentIcon
					className="size-5"
					iconId={agent.iconId}
					presetId={agent.id}
				/>
			</span>
			<span className="min-w-0 flex-1 text-sm font-medium">{agent.label}</span>
			{added ? (
				<span className="flex min-w-0 shrink items-center gap-1.5 text-xs text-muted-foreground">
					<span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-green-500/15 text-green-500">
						<LuCheck className="size-3" />
					</span>
					<span className="truncate">
						{agent.builtIn ? (
							<Trans>Included</Trans>
						) : (
							<span {...recordingMaskProps}>{agent.cloudAccountLabel}</span>
						)}
					</span>
				</span>
			) : (
				<span className="flex shrink-0 items-center gap-1 text-xs font-medium">
					<Trans>Add</Trans>
					<LuChevronRight className="size-3.5 text-muted-foreground" />
				</span>
			)}
		</button>
	);
}
