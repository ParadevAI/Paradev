import { Trans } from "@lingui/react/macro";
import { useEffect, useRef } from "react";
import { LuCheck, LuChevronRight } from "react-icons/lu";
import { AgentIcon } from "renderer/components/AgentIcon";
import type { CloudAccountAgent } from "../../../../types";

interface AgentAccountRowProps {
	agent: CloudAccountAgent;
	focusOnOpen?: boolean;
	onOpen: () => void;
}

export function AgentAccountRow({
	agent,
	focusOnOpen = false,
	onOpen,
}: AgentAccountRowProps) {
	const added = agent.builtIn || agent.cloudAccountLabel !== null;
	const buttonRef = useRef<HTMLButtonElement>(null);
	const focusFirst = useRef(focusOnOpen);

	useEffect(() => {
		if (focusFirst.current) buttonRef.current?.focus();
	}, []);

	return (
		<button
			ref={buttonRef}
			className="flex w-full items-center gap-3 px-3 py-3 text-left outline-none enabled:hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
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
						{agent.builtIn ? <Trans>Included</Trans> : agent.cloudAccountLabel}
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
