import type { ReactNode } from "react";
import { AgentLogo } from "../../../../../../../AgentLogo";
import { type Session, totalChanges } from "../../../../../../sessions";
import { AgentState } from "../../../../../AgentState";
import { ChangeCount } from "../../../../../ChangeCount";
import { Pane } from "../../../../../Pane";
import { SessionLines } from "../../../../../SessionLines";

interface SessionPaneProps {
	session: Session;
	firstLine: number;
	children?: ReactNode;
}

export function SessionPane({
	session,
	firstLine,
	children,
}: SessionPaneProps) {
	const { agent, state, lines, changes } = session;

	return (
		<Pane
			title={
				<>
					<AgentLogo agent={agent} />
					race/{agent}
				</>
			}
			meta={
				<output>
					<AgentState state={state} />
				</output>
			}
			className="flex flex-col"
		>
			<pre className="flex-1 overflow-hidden px-4 pt-5 pb-3 font-[inherit] text-[0.8125rem] text-foreground leading-5 sm:px-6">
				<SessionLines lines={lines} firstLine={firstLine} />
				{children}
			</pre>
			<p className="flex justify-between gap-4 px-4 pb-4 text-(color:--tty-dim) text-xs leading-4 sm:px-6">
				<span className="truncate">
					~/.paradev/worktrees/acme-web/race/{agent}
				</span>
				<ChangeCount {...totalChanges(changes)} />
			</p>
		</Pane>
	);
}
