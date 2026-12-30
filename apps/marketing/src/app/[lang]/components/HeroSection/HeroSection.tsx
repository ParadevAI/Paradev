"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Github } from "lucide-react";
import { useState } from "react";
import { DownloadButton } from "../DownloadButton";
import { LoopingArt } from "../LoopingArt";
import { TrackedLink } from "../TrackedLink";
import { WaitlistModal } from "../WaitlistModal";
import { ApprovalCard } from "./components/ApprovalCard";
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
					<LoopingArt
						name="tower"
						width={1476}
						height={1512}
						priority
						className="relative mx-auto mt-2 w-full max-w-[36rem] lg:absolute lg:-top-9 lg:left-[calc(50%-12.45rem)] lg:mt-0 lg:w-[min(60.8vw,54.7rem)] lg:max-w-none"
						controlClassName="right-[9%] bottom-[9%]"
					/>
					<ApprovalCard className="absolute top-[6.75rem] right-8 z-10 hidden xl:grid" />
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
