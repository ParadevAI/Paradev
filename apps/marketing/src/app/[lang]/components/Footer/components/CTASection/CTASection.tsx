"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { track } from "@/lib/analytics";
import { DownloadButton } from "../../../DownloadButton";
import { WaitlistModal } from "../../../WaitlistModal";

export function CTASection() {
	const { i18n } = useLingui();
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<>
			<section className="relative mx-auto w-full max-w-7xl overflow-x-clip px-5 pt-24 pb-14 sm:px-8 lg:pt-[11.875rem] lg:pb-[9.375rem]">
				<Image
					alt=""
					src="/vision/factory/gate.webp"
					width={1100}
					height={1000}
					unoptimized
					className="pointer-events-none ml-auto h-auto w-full max-w-[26rem] select-none max-lg:mb-4 lg:absolute lg:top-[8.125rem] lg:-right-12 lg:w-[48%] lg:max-w-[38.5rem]"
				/>
				<div className="relative">
					<p className="mb-3.5 text-sm">
						<Trans>Get started</Trans>
					</p>
					<h2 className="text-[clamp(3.75rem,8.05vw,7.25rem)] leading-[0.98] tracking-[-0.058em]">
						<Trans>
							Build
							<br />
							your own
						</Trans>
					</h2>
					<p className="mt-7 text-[1.0625rem] tracking-[-0.012em] text-muted-foreground">
						<Trans>
							Free to start. Your first agent is running in minutes.
						</Trans>
					</p>
					<div className="mt-6 flex flex-wrap items-center gap-2.5">
						<DownloadButton
							source="footer"
							onJoinWaitlist={() => setIsWaitlistOpen(true)}
						/>
						<Link
							href={
								i18n.locale === "en"
									? "/enterprise"
									: `/${i18n.locale}/enterprise`
							}
							className="site-button site-button-secondary"
							onClick={() =>
								track("contact_sales_clicked", { source: "footer" })
							}
						>
							<Trans>Contact sales</Trans>
						</Link>
					</div>
				</div>
			</section>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
