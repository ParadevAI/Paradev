import { Trans } from "@lingui/react/macro";
import { CheckItem } from "../../../CheckItem";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

export function MobileQaCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Mobile QA</Trans>}
			description={
				<Trans>
					Agents install your build on an iPhone or Android phone and tap
					through it.
				</Trans>
			}
		>
			<Panel className="absolute top-[5.25rem] left-9 hidden w-[12.9rem] sm:block">
				<p className="flex h-10 items-center justify-between border-b border-ink px-3.5 font-semibold">
					iPhone
					<span className="font-mono text-xs font-normal text-muted-foreground">
						<Trans>live</Trans>
					</span>
				</p>
				<CheckItem step={2}>Installed the build</CheckItem>
				<CheckItem step={5}>Opened Lisbon</CheckItem>
				<CheckItem step={8} pending>
					Tapping Book
				</CheckItem>
			</Panel>
			<div className="absolute top-[1.875rem] left-1/2 h-[26rem] w-[13rem] -translate-x-1/2 rounded-t-[2.25rem] border-2 border-ink bg-card px-4 pt-3 text-sm sm:right-[3.75rem] sm:left-auto sm:translate-x-0">
				<div className="mb-4 flex items-center text-xs">
					9:41
					<i className="ml-6 h-4 w-14 rounded-full bg-ink" />
				</div>
				<p className="text-[1.375rem] leading-tight font-semibold tracking-[-0.03em]">
					Lisbon
				</p>
				<p className="text-[0.8125rem] text-muted-foreground">
					Fri 9 to Mon 12
				</p>
				<svg
					aria-hidden="true"
					viewBox="0 0 186 100"
					className="my-2.5 w-full border border-ink bg-fog"
				>
					<circle cx="148" cy="26" r="11" className="fill-card stroke-ink" />
					<path
						d="M0 82 42 42 70 68 110 28 186 80V100H0Z"
						className="fill-ink"
					/>
				</svg>
				<p className="flex justify-between">
					3 nights
					<span className="font-semibold">$412</span>
				</p>
				<div className="relative mt-2.5 grid h-10 place-items-center rounded-full bg-ink text-white">
					Book
					<i
						style={playStep(9)}
						className="play-pop absolute top-1.5 right-5 size-7 rounded-full border border-dashed border-ink bg-concrete"
					/>
				</div>
			</div>
		</FeatureCard>
	);
}
