import { Trans } from "@lingui/react/macro";
import { CheckItem } from "../../../CheckItem";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

export function MobileQaCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			backdrop="ember"
			className={className}
			title={<Trans>Mobile QA</Trans>}
			description={
				<Trans>
					Agents install your build on an iPhone or Android phone and tap
					through it.
				</Trans>
			}
		>
			<div className="flex flex-1 items-center justify-center gap-8 px-5 pt-8 sm:gap-14 sm:px-6">
				<Panel className="hidden w-[15rem] sm:block">
					<div className="flex justify-between border-b border-border px-4 py-3">
						iPhone
						<span className="text-[0.8125rem] text-muted-foreground">
							<Trans>Live</Trans>
						</span>
					</div>
					<div className="px-4 py-1.5">
						<CheckItem step={2}>Installed the build</CheckItem>
						<CheckItem step={5}>Opened Lisbon</CheckItem>
						<CheckItem step={8} pending>
							Tapping Book
						</CheckItem>
					</div>
				</Panel>
				<div className="h-[19rem] w-[13.375rem] shrink-0 self-end rounded-t-[34px] border-[7px] border-[#161513] border-b-0 bg-card p-4 text-sm text-foreground shadow-[0_24px_50px_-12px_#0009]">
					<div className="flex justify-between px-1 pb-3.5 text-xs">
						<span>9:41</span>
						<span className="text-muted-foreground">5G</span>
					</div>
					<p className="text-[1.4375rem] leading-tight tracking-[-0.035em]">
						Lisbon
					</p>
					<p className="text-[0.8125rem] text-muted-foreground">
						Fri 9 to Mon 12
					</p>
					<div className="my-3 h-[5.75rem] rounded-xl bg-linear-to-b from-[#ffd9bc] via-[#ff9a5c] via-60% to-ember-ink" />
					<div className="flex justify-between">
						<span className="text-muted-foreground">3 nights</span>
						<span>$412</span>
					</div>
					<div className="relative mt-2.5 grid h-9 place-items-center rounded-[10px] bg-ember text-white">
						Book
						<i
							style={playStep(9)}
							className="play-pop absolute top-3 left-[66%] size-7 rounded-full bg-white/45 ring-1 ring-white/70"
						/>
					</div>
				</div>
			</div>
		</FeatureCard>
	);
}
