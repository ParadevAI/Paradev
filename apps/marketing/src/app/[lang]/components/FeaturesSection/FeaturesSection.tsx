"use client";

import { useLingui } from "@lingui/react/macro";
import Link from "next/link";
import { LuArrowUpRight } from "react-icons/lu";
import { AutomationsDemo } from "./components/AutomationsDemo";
import { CliDemo } from "./components/CliDemo";
import { FeatureDemo } from "./components/FeatureDemo";
import { ParallelExecutionDemo } from "./components/ParallelExecutionDemo";
import { UniversalCompatibilityDemo } from "./components/UniversalCompatibilityDemo";
import { FEATURES } from "./constants";

const DEMOS = {
	"agent-independence": {
		Component: UniversalCompatibilityDemo,
		background: "bg-muted",
	},
	"parallel-execution": {
		Component: ParallelExecutionDemo,
		background: "bg-[#e2ebf4] feature-pattern text-cobalt",
	},
	automations: {
		Component: AutomationsDemo,
		background: "bg-[#e2eee6] feature-pattern text-pine",
	},
	"cli-sdk": { Component: CliDemo, background: "bg-muted" },
};

export function FeaturesSection() {
	const { t, i18n } = useLingui();

	return (
		<section
			id="features"
			className="mx-auto grid w-full max-w-7xl scroll-mt-16 gap-x-5 gap-y-12 px-5 py-14 sm:px-8 sm:py-24 lg:grid-cols-2 lg:gap-y-3"
		>
			{FEATURES.map((feature) => {
				const { Component, background } = DEMOS[feature.id];
				return (
					<div
						key={feature.id}
						className="grid gap-3 lg:row-span-3 lg:grid-rows-subgrid lg:[&:nth-child(n+3)]:mt-14"
					>
						<h2 className="max-w-[28rem] text-balance text-3xl font-[430] tracking-[-0.04em] leading-[1.1] sm:text-[2rem]">
							{feature.href ? (
								<Link
									href={
										i18n.locale === "en"
											? feature.href
											: `/${i18n.locale}${feature.href}`
									}
									className="group rounded-sm transition-colors hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand"
								>
									{t(feature.title)}
									<LuArrowUpRight
										aria-hidden
										className="ml-1 inline size-[0.75em] align-baseline text-brand transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:-translate-y-0.5"
									/>
								</Link>
							) : (
								t(feature.title)
							)}
						</h2>
						<p className="max-w-lg text-pretty text-base text-muted-foreground leading-relaxed">
							{t(feature.description)}
						</p>
						<FeatureDemo
							className={`mt-3 rounded-2xl ring-1 ring-inset ring-foreground/5 sm:min-h-[21rem] ${background}`}
						>
							<Component />
						</FeatureDemo>
					</div>
				);
			})}
		</section>
	);
}
