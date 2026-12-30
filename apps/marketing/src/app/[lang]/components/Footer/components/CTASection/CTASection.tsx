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
			<section className="w-full bg-[#141414] text-paper [--background:#141414] [--card:#232323] [--foreground:#fbfbf9] [--brand:#87cae3]">
				<div className="mx-auto grid max-w-[92rem] grid-cols-2 items-center justify-items-center gap-4 px-5 pt-16 pb-8 md:grid-cols-[1fr_1.6fr_1fr] md:gap-6 md:px-8 md:py-16">
					<Image
						alt=""
						src="/vision/blocks/queue.webp"
						width={432}
						height={400}
						unoptimized
						className="h-auto w-full max-w-[22rem]"
					/>
					<div className="flex flex-col items-center gap-7 text-center max-md:-order-1 max-md:col-span-2 max-md:pb-4">
						<h2 className="display-heading">
							<Trans>Put your agents to work.</Trans>
						</h2>
						<div className="flex flex-wrap items-center justify-center gap-2">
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
					<Image
						alt=""
						src="/vision/blocks/merged.webp"
						width={432}
						height={400}
						unoptimized
						className="h-auto w-full max-w-[22rem]"
					/>
				</div>
			</section>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
