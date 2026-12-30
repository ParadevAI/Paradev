import { Trans } from "@lingui/react/macro";
import { IconTile } from "../IconTile";
import { LoopingArt } from "../LoopingArt";
import { Panel } from "../Panel";
import { PlayOnView, playStep } from "../PlayOnView";
import { SectionIntro } from "../SectionIntro";

const PROGRESS = [
	{ action: "Read", text: "roadmap.md" },
	{ action: "Read", text: "120 issues" },
	{ action: "Started", text: "120 threads" },
];

const DECISIONS = [
	{ text: "Merge the export fix", source: "#486" },
	{ text: "Keep local time, or switch to UTC?", source: "billing" },
	{ text: "Approve the new pricing page", source: "web" },
	{ text: "Rotate the staging key", source: "infra" },
];

export function DevsSection() {
	const points = [
		{
			id: "split",
			title: <Trans>Splits the work</Trans>,
			text: (
				<Trans>
					One request becomes a thread for each piece, with its own branch and
					pull request.
				</Trans>
			),
		},
		{
			id: "read",
			title: <Trans>Reads every report</Trans>,
			text: (
				<Trans>
					A Dev hears from each agent when it finishes, then updates the plan.
				</Trans>
			),
		},
		{
			id: "decide",
			title: <Trans>Brings you the decisions</Trans>,
			text: (
				<Trans>
					Questions and blockers arrive in one short list. Answer in a line.
				</Trans>
			),
		},
	];

	return (
		<section className="overflow-x-clip bg-background pt-20 lg:pt-28">
			<div className="line-shell">
				<SectionIntro
					title={
						<Trans>
							One Dev runs
							<br />
							hundreds of agents.
						</Trans>
					}
				>
					<Trans>
						Devs are long-lived agents. A Dev plans the work, splits it up and
						runs the crew. It only comes to you when something needs you.
					</Trans>
				</SectionIntro>
			</div>
			<PlayOnView className="relative border-y border-ink bg-concrete select-none lg:h-[max(43rem,47.9vw)]">
				<LoopingArt
					name="floor"
					width={2560}
					height={1226}
					fill
					className="relative h-[24rem] lg:absolute lg:inset-0 lg:h-full"
					controlClassName="right-5 bottom-5"
				/>
				<div
					aria-hidden
					className="line-shell relative -mt-16 grid gap-3 pb-6 sm:grid-cols-2 lg:mt-0 lg:flex lg:items-start lg:justify-between lg:pt-[3.25rem]"
				>
					<Panel className="lg:w-[22rem]">
						<div className="border-b border-ink p-[1.125rem]">
							<div className="mb-3 flex items-center gap-2.5">
								<IconTile tone="ink">M</IconTile>
								<span className="font-semibold">Maya</span>
								<span className="text-xs text-muted-foreground">2:47 PM</span>
							</div>
							<p className="text-base">Ship everything on the Q4 roadmap.</p>
						</div>
						<div className="p-[1.125rem]">
							<p className="mb-1 font-semibold">Dev</p>
							{PROGRESS.map((step, index) => (
								<p
									key={step.text}
									style={playStep(3 + index * 2)}
									className="play-step flex leading-[1.6rem]"
								>
									<span className="w-[3.625rem] text-muted-foreground">
										{step.action}
									</span>
									{step.text}
								</p>
							))}
						</div>
					</Panel>
					<Panel className="lg:w-[22.625rem]">
						<div className="flex h-11 items-center justify-between bg-ember px-[1.125rem] font-semibold">
							<Trans>Needs you</Trans>
							<span>{DECISIONS.length}</span>
						</div>
						{DECISIONS.map((decision, index) => (
							<div
								key={decision.text}
								className="border-t border-ink px-[1.125rem]"
							>
								<div
									style={playStep(8 + index * 2)}
									className="play-step flex h-12 items-center justify-between gap-3"
								>
									<span className="truncate">{decision.text}</span>
									<span className="font-mono text-xs text-muted-foreground">
										{decision.source}
									</span>
								</div>
							</div>
						))}
						<p className="border-t border-ink bg-fog px-[1.125rem] py-2.5 text-[0.8125rem] text-muted-foreground">
							116 more running, nothing for you to do
						</p>
					</Panel>
				</div>
			</PlayOnView>
			<ul className="line-shell grid gap-8 pt-12 pb-20 md:grid-cols-3 md:gap-6 lg:pb-24">
				{points.map((point) => (
					<li key={point.id}>
						<h3 className="text-xl font-medium tracking-[-0.03em]">
							{point.title}
						</h3>
						<p className="mt-2 max-w-[20rem] text-pretty text-[0.9375rem] leading-[1.42] text-muted-foreground">
							{point.text}
						</p>
					</li>
				))}
			</ul>
		</section>
	);
}
