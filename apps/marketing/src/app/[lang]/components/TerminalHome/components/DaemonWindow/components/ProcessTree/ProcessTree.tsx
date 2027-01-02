import { Trans } from "@lingui/react/macro";
import { AgentState, type SessionState } from "../../../AgentState";
import { Pane } from "../../../Pane";

const SESSIONS: { branch: string; agent: string; state: SessionState }[] = [
	{ branch: "├─", agent: "claude", state: "idle" },
	{ branch: "├─", agent: "codex", state: "working" },
	{ branch: "└─", agent: "opencode", state: "blocked" },
];

const ROW = "flex items-center justify-between gap-4";

export function ProcessTree() {
	return (
		<Pane title={<Trans>after ⌘Q</Trans>} className="hidden flex-1 lg:block">
			<ul
				aria-hidden="true"
				className="px-6 pt-7 pb-6 text-[0.8125rem] text-foreground leading-6"
			>
				<li className={`${ROW} text-(color:--tty-dim)`}>
					<span>
						<Trans>Paradev app</Trans>
					</span>
					<span>
						<Trans context="state of a process">quit</Trans>
					</span>
				</li>
				<li className={`${ROW} text-(color:--tty-dim)`}>
					<span>
						<Trans>host service</Trans>
					</span>
					<span>
						<Trans context="state of a process">stopped</Trans>
					</span>
				</li>
				<li className={ROW}>
					<span>
						<Trans>terminal daemon</Trans>
					</span>
					<span className="text-(color:--tty-green)">
						<Trans context="state of a process">running</Trans>
					</span>
				</li>
				{SESSIONS.map(({ branch, agent, state }) => (
					<li key={agent} className={ROW}>
						<span>
							<span className="text-(color:--tty-dim)">{branch} </span>
							race/{agent}
						</span>
						<AgentState state={state} />
					</li>
				))}
			</ul>
		</Pane>
	);
}
