"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import Link from "next/link";
import { useState } from "react";
import { FaGithub } from "react-icons/fa";
import { DownloadButton } from "../DownloadButton";
import { LoopingArt } from "../LoopingArt";
import { ParadevMark } from "../ParadevMark";
import { TrackedLink } from "../TrackedLink";
import { WaitlistModal } from "../WaitlistModal";
import { CustomerLogos } from "./components/CustomerLogos";

export function HeroSection() {
	const { i18n } = useLingui();
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<>
			<section className="relative overflow-x-clip bg-concrete">
				<LoopingArt
					name="tower"
					width={1476}
					height={1376}
					priority
					className="absolute top-1.5 left-[46%] hidden w-[min(51.25vw,64rem)] lg:block"
					controlClassName="right-6 bottom-6"
				/>
				<div className="line-shell relative pt-10 pb-12 lg:min-h-[max(45rem,49vw)] lg:pt-[max(3.75rem,5.4vw)]">
					<Link
						href={
							i18n.locale === "en"
								? "/blog/superset-is-now-paradev"
								: `/${i18n.locale}/blog/superset-is-now-paradev`
						}
						className="group mb-6 inline-flex lg:max-w-[33rem] items-center gap-2.5 rounded-md bg-[#eeeee4] px-3 py-1.5 text-[0.8125rem] font-medium"
					>
						<ParadevMark className="h-3.5 w-auto text-ember" />
						<Trans>
							Superset is now Paradev. Also, we raised an $11.5M seed
						</Trans>
						<span
							aria-hidden
							className="transition-transform group-hover:translate-x-0.5"
						>
							→
						</span>
					</Link>
					<h1 className="max-w-[7.4em] [word-break:auto-phrase] text-balance text-[clamp(2.875rem,5.15vw,6.25rem)] leading-[0.98] font-medium tracking-[-0.052em]">
						<Trans>Build your own self-improving software factory.</Trans>
					</h1>
					<p
						id="hero-subheadline"
						className="mt-6 max-w-[22rem] text-pretty text-[1.0625rem] leading-[1.45] text-muted-foreground 2xl:max-w-[28rem] 2xl:text-xl"
					>
						<Trans>
							Run hundreds of agents on any model, in the cloud and on your own
							machines.
						</Trans>
					</p>
					<div className="mt-6 flex flex-wrap items-center gap-2.5">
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
							<FaGithub aria-hidden className="size-4" />
							<Trans>Star on GitHub</Trans>
						</TrackedLink>
					</div>
					<LoopingArt
						name="tower"
						width={1476}
						height={1376}
						className="relative -mx-2 mt-8 lg:hidden"
						controlClassName="right-2 bottom-2"
					/>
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
