import { Trans } from "@lingui/react/macro";
import { Check, GitPullRequest } from "lucide-react";
import Image from "next/image";
import { FeatureCard } from "../../../FeatureCard";
import { MergeChip } from "../../../MergeChip";
import { Panel } from "../../../Panel";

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
			<Image
				src="/vision/factory/loop.webp"
				alt=""
				width={1200}
				height={880}
				unoptimized
				className="pointer-events-none mx-auto h-auto w-full max-w-[37.5rem] lg:absolute lg:bottom-0 lg:left-[4%] lg:w-[50%] xl:left-[7.5%]"
			/>
			<Panel className="mx-5 mb-6 px-[1.375rem] pt-[1.125rem] pb-[1.375rem] sm:mx-6 lg:absolute lg:right-6 lg:bottom-9 lg:mx-0 lg:mb-0 lg:w-[25.625rem]">
				<div className="flex items-center gap-2.5 pb-3">
					<GitPullRequest strokeWidth={1.5} className="size-[0.9375rem]" />
					<span className="flex-1">Keep what they typed</span>
					<span className="font-mono text-[0.8125rem] text-muted-foreground">
						#484
					</span>
				</div>
				{EVENTS.map((event) => (
					<div
						key={event.time}
						className="flex items-center gap-3.5 border-t border-border py-[13px]"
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
						<Check strokeWidth={1.5} className="size-4 shrink-0 text-leaf" />
					</div>
				))}
				<div className="mt-2 flex items-center justify-between gap-3 rounded-[10px] bg-ember/8 p-[13px]">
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
