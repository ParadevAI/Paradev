import { Trans } from "@lingui/react/macro";
import { CountUp } from "../../../CountUp";
import { FeatureCard } from "../../../FeatureCard";
import { playStep } from "../../../PlayOnView";

const VERSIONS = [
	{ name: "A", passRate: 61, height: 70 },
	{ name: "B", passRate: 72, height: 104 },
	{ name: "C", passRate: 88, height: 160, best: true },
	{ name: "D", passRate: 66, height: 86 },
];

export function ExperimentsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Experiments and evals</Trans>}
			description={
				<Trans>
					Run every version at once, each on its own machine. Keep the one that
					wins.
				</Trans>
			}
		>
			<div className="mt-auto flex items-end gap-3 px-5 pt-10 sm:px-6">
				{VERSIONS.map((version, index) => (
					<div key={version.name} className="min-w-0 flex-1">
						<p
							className={`tracking-[-0.04em] ${version.best ? "text-[1.625rem] leading-tight text-ember-ink" : "text-xl"}`}
						>
							<CountUp value={version.passRate} />%
						</p>
						<p className="mb-2 truncate text-[0.8125rem] text-muted-foreground">
							{version.name}
							{version.best && (
								<>
									, <Trans>keep</Trans>
								</>
							)}
						</p>
						<div
							className={`play-grow rounded-t-lg bg-linear-to-b ${version.best ? "from-[#ff8a4a] to-[#eb4f10]" : "from-[#d3d0c7] to-[#e9e7e1]"}`}
							style={{ height: version.height, ...playStep(index) }}
						/>
					</div>
				))}
			</div>
		</FeatureCard>
	);
}
