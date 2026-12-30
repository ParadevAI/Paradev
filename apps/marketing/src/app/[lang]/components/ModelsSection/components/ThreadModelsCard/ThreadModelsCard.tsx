import { Trans } from "@lingui/react/macro";
import { type AgentId, AgentLogo } from "../../../AgentLogo";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const THREADS: { agent: AgentId; task: string; model: string }[] = [
	{
		agent: "claude",
		task: "Split the billing service",
		model: "Claude Opus 5.6",
	},
	{ agent: "claude", task: "Fix the date label", model: "Claude Haiku 5.5" },
	{ agent: "codex", task: "Rewrite the search query", model: "GPT-6.1 Sol" },
	{ agent: "gemini", task: "Read the error logs", model: "Gemini 3.8 Flash" },
];

export function ThreadModelsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>A model per thread</Trans>}
			description={
				<Trans>
					A strong model for the hard refactor. A fast one for the small fixes.
				</Trans>
			}
		>
			<Panel className="mx-5 my-auto divide-y divide-ink sm:mx-[1.875rem]">
				{THREADS.map((thread, index) => (
					<div
						key={thread.task}
						className="flex h-[3.625rem] flex-col justify-center px-4"
					>
						<p className="font-medium">{thread.task}</p>
						<p
							style={playStep(2 + index * 2)}
							className="play-step flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground"
						>
							<span className="origin-left scale-[0.8]">
								<AgentLogo mono agent={thread.agent} />
							</span>
							{thread.model}
						</p>
					</div>
				))}
			</Panel>
		</FeatureCard>
	);
}
