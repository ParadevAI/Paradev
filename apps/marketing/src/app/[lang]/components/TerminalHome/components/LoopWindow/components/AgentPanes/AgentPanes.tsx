import { cn } from "@superset/ui/utils";
import { CLAUDE_SESSION, CODEX_SESSION } from "../../../../sessions";
import { BlockedPane } from "./components/BlockedPane";
import { SessionPane } from "./components/SessionPane";

interface AgentPanesProps {
	className?: string;
}

export function AgentPanes({ className }: AgentPanesProps) {
	return (
		<div className={cn("grid lg:grid-rows-3", className)}>
			<SessionPane session={CLAUDE_SESSION} firstLine={12} />
			<SessionPane session={CODEX_SESSION} firstLine={16} />
			<BlockedPane firstLine={20} />
		</div>
	);
}
