"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import Link from "next/link";
import { useState } from "react";
import { track } from "@/lib/analytics";
import { DownloadButton } from "../../../DownloadButton";
import { LoopingArt } from "../../../LoopingArt";
import { WaitlistModal } from "../../../WaitlistModal";

export function CTASection() {
	const { i18n } = useLingui();
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<>
			<section className="line-shell relative py-20 lg:flex lg:min-h-[max(52rem,57vw)] lg:items-center 2xl:min-h-[70rem]">
				<div className="relative z-10">
					<h2 className="line-heading">
						<Trans>
							Build
							<br />
							your own.
						</Trans>
					</h2>
					<div className="mt-9 flex flex-wrap items-center gap-2.5">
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
				<LoopingArt
					name="night"
					width={1460}
					height={1362}
					className="relative mt-12 w-full lg:absolute lg:top-24 lg:left-[41%] lg:mt-0 lg:w-[65%]"
					controlClassName="right-4 bottom-4 border-white/40 bg-[#262626] text-white hover:bg-[#333]"
				/>
			</section>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
