import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CountUp } from "../../../CountUp";
import { FeatureCard } from "../../../FeatureCard";
import { Panel } from "../../../Panel";

const VARIANTS = [
	{ name: "A", passRate: 61 },
	{ name: "B", passRate: 72 },
	{ name: "C", passRate: 88, best: true },
	{ name: "D", passRate: 66 },
];

export function ExperimentsCard({ className }: { className?: string }) {
	return (
		<FeatureCard
			className={className}
			title={<Trans>Experiments and evals</Trans>}
			description={
				<Trans>
					Run every variant at once, each on its own machine. Keep the one that
					wins.
				</Trans>
			}
		>
			<Image
				src="/vision/line/evals.svg"
				alt=""
				width={414}
				height={321}
				unoptimized
				className="absolute bottom-6 left-3 h-auto w-60 sm:w-[20.25rem] sm:bottom-9 sm:left-4 2xl:w-[23rem]"
			/>
			<Panel className="absolute top-5 right-5 w-28 bg-card sm:top-[4.375rem] sm:right-[2.125rem] sm:w-[9.75rem]">
				<p className="px-3.5 py-2.5 text-[0.8125rem] font-medium max-sm:truncate">
					<Trans>Pass rate</Trans>
				</p>
				{VARIANTS.map((variant) => (
					<p
						key={variant.name}
						className={`flex h-8 items-center gap-2 border-t border-ink px-3.5 sm:h-10 ${variant.best ? "bg-ink text-white" : ""}`}
					>
						{variant.name}
						{variant.best && (
							<span className="text-xs max-sm:hidden">
								<Trans>keep</Trans>
							</span>
						)}
						<span className="ml-auto font-mono text-[0.8125rem]">
							<CountUp value={variant.passRate} />%
						</span>
					</p>
				))}
			</Panel>
		</FeatureCard>
	);
}
