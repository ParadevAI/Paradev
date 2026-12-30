import { Trans } from "@lingui/react/macro";
import { FileText, ListChecks, Split } from "lucide-react";
import { EmberDot } from "../EmberDot";
import { IconTile } from "../IconTile";
import { LoopingArt } from "../LoopingArt";
import { Panel } from "../Panel";
import { PlayOnView, playStep } from "../PlayOnView";
import { SectionIntro } from "../SectionIntro";

const PROGRESS = [
	{ icon: FileText, text: "Read roadmap.md" },
	{ icon: ListChecks, text: "Planned 120 issues" },
	{ icon: Split, text: "Started 120 threads" },
];

const DECISIONS = [
	{ text: "Merge the export fix", source: "#486" },
	{ text: "Local time, or switch to UTC?", source: "billing" },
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
					It hears from each agent when it finishes, then updates the plan.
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
		<section className="relative overflow-x-clip pt-24 sm:pt-32">
			<div className="relative z-10 mx-auto max-w-7xl px-5 sm:px-8">
				<SectionIntro
					eyebrow={<Trans>Devs</Trans>}
					title={
						<Trans>
							One Dev runs
							<br />
							hundreds of agents
						</Trans>
					}
				>
					<Trans>
						A Dev is an agent that stays. It plans the work, splits it up and
						runs the crew, then comes to you only when something needs a
						decision.
					</Trans>
				</SectionIntro>
			</div>
			<PlayOnView className="relative select-none lg:-mt-2.5 lg:h-[40rem]">
				<LoopingArt
					name="floor"
					width={1800}
					height={850}
					className="relative left-1/2 -ml-[25rem] w-[50rem] sm:-ml-[32rem] sm:w-[64rem] lg:absolute lg:-top-5 lg:-ml-[45rem] lg:w-[90rem]"
					controlClassName="bottom-14 left-1/2 -translate-x-1/2 lg:bottom-16"
				/>
				<div
					aria-hidden
					className="relative mx-auto -mt-10 grid h-full max-w-7xl gap-3 px-5 sm:grid-cols-2 sm:px-8 lg:mt-0 lg:block"
				>
					<Panel className="px-5 py-[1.125rem] lg:absolute lg:top-[4.625rem] lg:left-8 lg:w-[21rem]">
						<div className="mb-3 flex items-center gap-2.5">
							<IconTile>M</IconTile>
							Maya
							<span className="text-[0.8125rem] text-muted-foreground">
								9:02
							</span>
						</div>
						<p className="text-[1.0625rem] leading-snug tracking-[-0.012em]">
							Ship everything on the Q4 roadmap.
						</p>
						<div className="mt-4 flex flex-col gap-[7px] border-t border-border pt-3 text-muted-foreground">
							{PROGRESS.map((step, index) => (
								<span
									key={step.text}
									style={playStep(3 + index * 2)}
									className="play-step flex items-center gap-2.5"
								>
									<step.icon strokeWidth={1.5} className="size-[0.9375rem]" />
									{step.text}
								</span>
							))}
						</div>
					</Panel>
					<Panel className="overflow-hidden lg:absolute lg:top-[16.875rem] lg:right-8 lg:w-[20.625rem]">
						<div className="divide-y divide-border px-5">
							<div className="flex items-center justify-between py-3">
								<span className="flex items-center gap-2 text-ember-ink">
									<EmberDot />
									<Trans>Needs you</Trans>
								</span>
								<span className="text-muted-foreground">
									{DECISIONS.length}
								</span>
							</div>
							{DECISIONS.map((decision, index) => (
								<div
									key={decision.text}
									style={playStep(9 + index * 2)}
									className="flex h-11 items-center justify-between gap-3"
								>
									<span className="play-step truncate">{decision.text}</span>
									<span className="play-step text-[0.8125rem] text-muted-foreground">
										{decision.source}
									</span>
								</div>
							))}
						</div>
						<p className="bg-muted px-5 py-3 text-[0.8125rem] text-muted-foreground">
							116 more running. Nothing for you to do.
						</p>
					</Panel>
				</div>
			</PlayOnView>
			<div className="relative mx-auto max-w-7xl px-5 pt-10 sm:px-8 lg:pt-2">
				<ul className="grid gap-7 md:grid-cols-3 md:gap-0 md:divide-x md:divide-border">
					{points.map((point) => (
						<li key={point.id} className="md:px-8 md:first:pl-0">
							<h3 className="text-lg tracking-[-0.014em]">{point.title}</h3>
							<p className="mt-1.5 text-pretty text-sm leading-normal text-muted-foreground">
								{point.text}
							</p>
						</li>
					))}
				</ul>
				<hr className="mt-20 border-border sm:mt-[6.875rem]" />
			</div>
		</section>
	);
}
