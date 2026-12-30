"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Check, Github } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { DownloadButton } from "../DownloadButton";
import { EmberDot } from "../EmberDot";
import { MergeChip } from "../MergeChip";
import { Panel } from "../Panel";
import { TrackedLink } from "../TrackedLink";
import { WaitlistModal } from "../WaitlistModal";
import { CustomerLogos } from "./components/CustomerLogos";

export function HeroSection() {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<>
			<section className="relative overflow-x-clip">
				<div className="relative mx-auto max-w-7xl px-5 sm:px-8 lg:min-h-[50rem]">
					<div className="relative z-10 pt-14 lg:pt-[7.25rem]">
						<p className="mb-5 flex items-center gap-3 text-sm">
							Paradev
							<span aria-hidden className="h-3.5 w-px bg-border" />
							<span className="text-muted-foreground">
								<Trans>Open-source agent orchestration</Trans>
							</span>
						</p>
						<h1 className="max-w-[9.5em] text-balance text-[clamp(2.75rem,5.07vw,4.5625rem)] leading-[1.03] tracking-[-0.048em] lg:max-w-[7.15em]">
							<Trans>Build your own self-improving software factory</Trans>
						</h1>
						<p
							id="hero-subheadline"
							className="mt-6 max-w-[25rem] text-pretty text-lg leading-normal tracking-[-0.012em] text-muted-foreground"
						>
							<Trans>
								<span className="text-foreground">
									Run hundreds of agents on any model.
								</span>{" "}
								Every finished piece of work feeds the next one, and nothing
								ships until you say so.
							</Trans>
						</p>
						<div className="mt-7 flex flex-wrap items-center gap-2.5">
							<DownloadButton
								source="hero"
								onJoinWaitlist={() => setIsWaitlistOpen(true)}
							/>
							<TrackedLink
								href={COMPANY.GITHUB_URL}
								event="github_clicked"
								properties={{ source: "hero" }}
								target="_blank"
								rel="noopener noreferrer"
								className="site-button site-button-secondary"
							>
								<Github
									aria-hidden
									strokeWidth={1.5}
									className="size-[0.9375rem]"
								/>
								<Trans>Star on GitHub</Trans>
							</TrackedLink>
						</div>
					</div>
					<Image
						src="/vision/factory/tower.webp"
						alt=""
						width={1672}
						height={1713}
						preload
						unoptimized
						className="pointer-events-none mx-auto mt-6 h-auto w-full max-w-[34rem] select-none lg:absolute lg:top-1.5 lg:left-[calc(50%-11.5rem)] lg:mt-0 lg:w-[min(58vw,52.25rem)] lg:max-w-none"
					/>
					<Panel className="absolute top-[6.75rem] right-8 z-10 hidden min-w-[14.625rem] px-3.5 whitespace-nowrap pt-3.5 pb-3 xl:block">
						<div aria-hidden>
							<div className="flex items-center justify-between text-[0.8125rem]">
								<span className="flex items-center gap-2 text-ember-ink">
									<EmberDot />
									<Trans>Waiting for you</Trans>
								</span>
								<span className="font-mono text-xs text-muted-foreground">
									#484
								</span>
							</div>
							<p className="mt-2 mb-2.5">Keep what they typed</p>
							<div className="flex items-center justify-between gap-4">
								<span className="flex items-center gap-1.5 text-[0.8125rem] text-leaf">
									<Check strokeWidth={1.5} className="size-3.5" />
									<Trans>5 checks passed</Trans>
								</span>
								<MergeChip />
							</div>
						</div>
					</Panel>
				</div>
				<div className="relative mx-auto max-w-7xl px-5 pt-10 pb-10 sm:px-8 lg:pt-0">
					<CustomerLogos />
				</div>
			</section>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
