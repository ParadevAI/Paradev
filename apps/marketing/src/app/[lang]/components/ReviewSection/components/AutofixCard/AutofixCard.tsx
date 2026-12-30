import { Trans } from "@lingui/react/macro";
import { Check, GitPullRequest } from "lucide-react";
import { FeatureCard } from "../../../FeatureCard";
import { LoopingArt } from "../../../LoopingArt";
import { MergeChip } from "../../../MergeChip";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const EVENTS = [
	{ time: "10:02", name: "Typecheck failed", fix: "Added the missing type" },
	{ time: "10:09", name: "Tom asked for a test", fix: "Wrote one, 28 lines" },
	{ time: "10:21", name: "Conflict with main", fix: "Kept both changes" },
	{
		time: "10:26",
		name: "Review agent found a gap",
		fix: "Handles two errors at once",
	},
];

export function AutofixCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Autofix</Trans>}
			description={
				<Trans>
					Failing checks, comments and conflicts go around again until it is
					ready.
				</Trans>
			}
		>
			<LoopingArt
				name="loop"
				width={1056}
				height={774}
				className="relative mx-auto w-full max-w-[37.5rem] lg:absolute lg:bottom-0 lg:left-[4%] lg:w-[50%] xl:left-[7.5%]"
				controlClassName="bottom-[7%] left-[2%]"
			/>
			<Panel className="mx-5 mb-6 px-[1.375rem] pt-[1.125rem] pb-[1.375rem] sm:mx-6 lg:absolute lg:right-6 lg:bottom-9 lg:mx-0 lg:mb-0 lg:w-[25.625rem]">
				<div className="flex items-center gap-2.5 pb-3">
					<GitPullRequest strokeWidth={1.5} className="size-[0.9375rem]" />
					<span className="flex-1">Keep what they typed</span>
					<span className="font-mono text-[0.8125rem] text-muted-foreground">
						#484
					</span>
				</div>
				{EVENTS.map((event, index) => (
					<div
						key={event.time}
						style={playStep(2 + index * 3)}
						className="play-step flex items-center gap-3.5 border-t border-border py-[13px]"
					>
						<span className="w-[2.625rem] font-mono text-[0.8125rem] text-muted-foreground">
							{event.time}
						</span>
						<div className="flex-1">
							<p>{event.name}</p>
							<p className="text-[0.8125rem] text-muted-foreground">
								{event.fix}
							</p>
						</div>
						<Check
							strokeWidth={1.5}
							className="play-pop size-4 shrink-0 text-leaf"
						/>
					</div>
				))}
				<div
					style={playStep(14)}
					className="play-step mt-2 flex items-center justify-between gap-3 rounded-[10px] bg-ember/8 p-[13px]"
				>
					<div>
						<p>
							<Trans>Ready to merge</Trans>
						</p>
						<p className="text-[0.8125rem] text-ember-ink">
							<Trans>Waiting for you</Trans>
						</p>
					</div>
					<MergeChip ember />
				</div>
			</Panel>
		</FeatureCard>
	);
}
