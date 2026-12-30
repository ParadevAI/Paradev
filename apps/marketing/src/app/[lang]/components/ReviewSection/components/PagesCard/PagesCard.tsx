import { Trans } from "@lingui/react/macro";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";
import { playStep } from "../../../PlayOnView";

const LOAD_LIMIT = 1200;
const LOADS = [
	{ load: 200, height: 34 },
	{ load: 400, height: 38 },
	{ load: 600, height: 42 },
	{ load: 800, height: 46 },
	{ load: 1000, height: 54 },
	{ load: 1200, height: 68 },
	{ load: 1400, height: 118 },
	{ load: 1600, height: 142 },
];

export function PagesCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Pages</Trans>}
			description={
				<Trans>
					Agents write up what they found. Your team replies on the page.
				</Trans>
			}
		>
			<Panel className="relative mx-5 mt-8 flex flex-1 flex-col rounded-b-none px-5 pt-[1.125rem] sm:mx-6">
				<p className="text-[1.3125rem] leading-normal tracking-[-0.035em]">
					Load test
				</p>
				<p className="text-[0.8125rem] text-muted-foreground">
					Checkout holds up to 1,200 requests a second.
				</p>
				<div className="mt-auto flex h-44 items-end gap-2">
					{LOADS.map((bar, index) => (
						<i
							key={bar.load}
							className={`play-grow flex-1 rounded-t-[5px] ${bar.load > LOAD_LIMIT ? "bg-ember" : "bg-[#d9d6cd]"}`}
							style={{ height: bar.height, ...playStep(index * 0.7) }}
						/>
					))}
				</div>
				<div
					style={playStep(9)}
					className="play-step absolute top-[6.25rem] left-5 w-[11.125rem]"
				>
					<Panel className="px-[13px] py-[9px] text-[0.8125rem]">
						<span className="text-ember-ink">Tom</span>
						<p className="text-foreground/80">What happens at 2,000?</p>
					</Panel>
				</div>
			</Panel>
		</FeatureCard>
	);
}
