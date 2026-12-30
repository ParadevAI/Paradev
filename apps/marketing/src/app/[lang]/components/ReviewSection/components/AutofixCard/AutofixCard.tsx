import { Trans } from "@lingui/react/macro";
import { Check } from "lucide-react";
import { LoopingArt } from "../../../LoopingArt";
import { MergeChip } from "../../../MergeChip";
import { PlayOnView, playStep } from "../../../PlayOnView";

const EVENTS = [
	{ time: "10:02", name: "Typecheck failed", fix: "Added the missing type" },
	{ time: "10:09", name: "Tom asked for a test", fix: "Wrote one, 28 lines" },
	{ time: "10:31", name: "Conflict with main", fix: "Kept both changes" },
];

export function AutofixCard({ className = "" }: { className?: string }) {
	return (
		<PlayOnView
			as="article"
			className={`play-card grid border border-ink bg-card lg:grid-cols-[55%_1fr] ${className}`}
		>
			<div className="relative grid place-items-center border-b border-ink bg-fog p-4 lg:border-r lg:border-b-0">
				<LoopingArt
					name="ring"
					width={1232}
					height={1100}
					className="w-full max-w-[30rem] 2xl:max-w-[37rem]"
					controlClassName="right-4 bottom-4"
				/>
			</div>
			<div className="flex flex-col">
				<div className="flex-1 px-5 py-7 sm:px-[1.875rem]">
					<h3 className="text-2xl leading-tight font-medium tracking-[-0.035em]">
						<Trans>Autofix</Trans>
					</h3>
					<p className="mt-1.5 max-w-[23rem] text-pretty text-[0.9375rem] leading-[1.4] text-muted-foreground">
						<Trans>
							Failing checks, review comments and merge conflicts go back to the
							agent. It keeps fixing until the pull request is ready to merge.
						</Trans>
					</p>
				</div>
				<div aria-hidden className="text-sm select-none">
					{EVENTS.map((event, index) => (
						<div
							key={event.time}
							className="border-t border-ink px-5 sm:px-[1.875rem]"
						>
							<div
								style={playStep(2 + index * 3)}
								className="play-step flex h-[4.5rem] items-center gap-5"
							>
								<span className="w-11 font-mono text-xs text-muted-foreground">
									{event.time}
								</span>
								<div className="flex-1">
									<p className="font-medium">{event.name}</p>
									<p className="text-[0.8125rem] text-muted-foreground">
										{event.fix}
									</p>
								</div>
								<Check strokeWidth={2} className="play-pop size-4 shrink-0" />
							</div>
						</div>
					))}
					<div className="flex h-[4.5rem] items-center gap-5 border-t border-ink bg-ember px-5 sm:px-[1.875rem]">
						<span className="w-11 font-mono text-xs">10:34</span>
						<div className="flex-1">
							<p className="font-medium">
								<Trans>Ready to merge</Trans>
							</p>
							<p className="text-[0.8125rem]">
								<Trans>Waiting for you</Trans>
							</p>
						</div>
						<MergeChip tone="ink" />
					</div>
				</div>
			</div>
		</PlayOnView>
	);
}
