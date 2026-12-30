import { Trans } from "@lingui/react/macro";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const LOAD_LIMIT = 1200;
const LOADS = [
	{ load: 200, height: 36 },
	{ load: 400, height: 40 },
	{ load: 600, height: 42 },
	{ load: 800, height: 47 },
	{ load: 1000, height: 52 },
	{ load: 1200, height: 64 },
	{ load: 1400, height: 92 },
	{ load: 1600, height: 126 },
];

export function PagesCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			tone="fog"
			title={<Trans>Pages</Trans>}
			description={
				<Trans>
					Agents write up what they found. Your team pins comments, and the
					agent updates the page.
				</Trans>
			}
		>
			<Panel className="relative mx-5 mt-7 flex flex-1 flex-col border-b-0 px-5 pt-4 sm:mx-[1.625rem]">
				<p className="text-xl font-semibold tracking-[-0.03em]">Load test</p>
				<p className="max-w-[17rem] text-[0.8125rem] leading-snug text-muted-foreground">
					Checkout holds up to 1,200 requests a second. After that, replies slow
					down.
				</p>
				<div className="mt-auto flex items-end gap-2.5 border-b border-ink">
					{LOADS.map((bar, index) => (
						<i
							key={bar.load}
							className={`play-grow flex-1 border border-b-0 border-ink ${bar.load > LOAD_LIMIT ? "bg-ink" : ""}`}
							style={{ height: bar.height, ...playStep(index * 0.7) }}
						/>
					))}
				</div>
				<div className="flex gap-2.5 py-1.5 text-center font-mono text-[0.625rem] text-muted-foreground">
					{LOADS.map((bar) => (
						<span key={bar.load} className="flex-1">
							{bar.load}
						</span>
					))}
				</div>
				<div
					style={playStep(9)}
					className="play-step absolute right-[25%] bottom-[7.25rem] border border-ink bg-card px-3 py-2 text-[0.8125rem]"
				>
					<p className="text-xs font-semibold">Tom</p>
					What happens at 2,000?
				</div>
			</Panel>
		</FeatureCard>
	);
}
