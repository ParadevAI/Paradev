import { Trans } from "@lingui/react/macro";
import { type AgentId, AgentLogo } from "../../../AgentLogo";
import { FeatureCard } from "../../../FeatureCard";
import { playStep } from "../../../PlayOnView";

const RUNS: { agent: AgentId; name: string; task: string }[] = [
	{ agent: "claude", name: "Claude Code", task: "Fixing the export" },
	{ agent: "codex", name: "Codex", task: "Writing the tests" },
	{ agent: "cursor", name: "Cursor Agent", task: "Updating the docs" },
];

export function AnyAgentCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Any agent</Trans>}
			description={
				<Trans>
					Claude Code, Codex, OpenCode and Cursor Agent, side by side.
				</Trans>
			}
		>
			<div className="relative mx-auto my-auto h-[15.8rem] w-[20rem] max-w-full">
				{RUNS.map((run, index) => (
					<div
						key={run.name}
						style={{
							top: `${index * 4.4}rem`,
							left: `${index * 1.3}rem`,
							...playStep(index * 3),
						}}
						className="play-step absolute h-[7rem] w-[17.375rem] border border-ink bg-card p-4 text-sm"
					>
						<p className="flex items-center gap-2.5 text-[0.9375rem]">
							<AgentLogo mono agent={run.agent} size={16} />
							{run.name}
						</p>
						<p className="mt-2 text-muted-foreground">{run.task}</p>
						<div className="mt-2.5 h-1.5 border border-ink">
							<div className="h-full w-[27%] bg-ink" />
						</div>
					</div>
				))}
			</div>
		</FeatureCard>
	);
}
