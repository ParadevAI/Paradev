import { Trans, useLingui } from "@lingui/react/macro";
import { AgentLogo } from "@/app/[lang]/components/AgentLogo";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { StateGlyph } from "@/app/[lang]/components/StateGlyph";
import { TestimonialQuote } from "@/app/[lang]/components/TestimonialQuote";
import { WORKSPACE_STATE_LABELS } from "@/lib/workspace-states";
import { COMMAND, STARTED_WORKSPACES } from "./constants";

export function AgentDelegation() {
	const { t } = useLingui();

	return (
		<div className="mt-16 grid gap-x-20 gap-y-8 sm:mt-20 lg:grid-cols-[25rem_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
			<div>
				<h3 className="text-balance font-light text-2xl text-foreground leading-[1.15] tracking-[-0.025em] sm:text-3xl">
					<Trans>Agents can start other agents.</Trans>
				</h3>
				<p className="mt-3 text-pretty text-base text-muted-foreground leading-relaxed">
					<Trans>
						Ask Claude Code or Codex to split a task. It starts a workspace for
						each part with the Paradev CLI or MCP server, then reads the
						results.
					</Trans>
				</p>
				<LocaleLink
					href="/agent-orchestration"
					className="mt-4 inline-block text-foreground text-sm underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground"
				>
					<Trans>Orchestration guide</Trans>
				</LocaleLink>
			</div>
			<div className="min-w-0 overflow-hidden rounded-xl border border-border bg-[#0b0b0b] max-sm:hidden lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
				<pre className="overflow-x-auto p-7 font-mono text-foreground/90 text-xs leading-6 xl:text-[13px]">
					<span className="text-muted-foreground">$ </span>
					{COMMAND}
				</pre>
				<ul>
					{STARTED_WORKSPACES.map(({ task, agent, agentName, state }) => (
						<li
							key={task}
							className="grid grid-cols-[0.75rem_13rem_1fr_auto] items-center gap-4 border-border border-t px-7 py-4 text-foreground text-sm"
						>
							<StateGlyph state={state} />
							{task}
							<span className="flex items-center gap-2 text-muted-foreground">
								<AgentLogo agent={agent} />
								<span className="lg:max-xl:hidden">{agentName}</span>
							</span>
							<span className="font-mono text-muted-foreground text-xs">
								{t(WORKSPACE_STATE_LABELS[state])}
							</span>
						</li>
					))}
				</ul>
			</div>
			<div className="border-border border-t pt-6">
				<TestimonialQuote quote="orchestration" />
			</div>
		</div>
	);
}
