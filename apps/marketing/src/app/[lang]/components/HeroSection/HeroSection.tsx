"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { Smartphone } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import { track } from "@/lib/analytics";
import { DownloadButton } from "../DownloadButton";
import { WaitlistModal } from "../WaitlistModal";
import { FactoryScene } from "./components/FactoryScene";

export function HeroSection() {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
	const [deviceStore, setDeviceStore] = useState<
		"app_store" | "google_play" | null
	>(null);

	useEffect(() => {
		const isIOS =
			/iphone|ipad|ipod/i.test(navigator.userAgent) ||
			(/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
		if (isIOS) setDeviceStore("app_store");
		else if (/android/i.test(navigator.userAgent))
			setDeviceStore("google_play");
	}, []);
	const { t, i18n } = useLingui();

	return (
		<>
			<section className="pt-14 md:pt-[4.75rem]">
				<div className="mx-auto grid max-w-7xl items-start gap-x-14 gap-y-5 px-5 sm:px-8 lg:grid-cols-[1fr_32%] lg:gap-y-6">
					<p className="col-span-full flex items-center gap-2.5 text-sm text-muted-foreground tracking-[-0.01em]">
						<span
							aria-hidden
							className="grid size-[17px] shrink-0 grid-cols-2 gap-px"
						>
							<span className="rounded-[2px] bg-sun" />
							<span className="rounded-[1px] bg-cobalt [mask:conic-gradient(black_0_0)_0_0/43%_43%_space]" />
							<span className="rounded-[2px] bg-[#fd8831]" />
							<span className="rounded-[2px] bg-[#6ac956]" />
						</span>
						<Trans>Open-source agent orchestration</Trans>
					</p>
					<h1 className="text-balance text-[clamp(min(10.5vw,3rem),4.8vw,4rem)] max-w-[15ch] leading-[1.015] font-normal tracking-[-0.05em] [overflow-wrap:anywhere]">
						<Trans>Build your software factory</Trans>
					</h1>
					<p
						id="hero-subheadline"
						className="max-w-xl text-pretty text-lg leading-[1.55] text-muted-foreground tracking-[-0.012em] lg:pt-2"
					>
						<Trans>
							<span className="text-foreground">
								Run Claude Code and Codex in parallel.
							</span>{" "}
							Review their changes and track how much you spend per merged pull
							request.
						</Trans>
					</p>
					<div className="col-span-full flex flex-wrap items-center gap-2 sm:mt-2">
						<DownloadButton
							source="hero"
							onJoinWaitlist={() => setIsWaitlistOpen(true)}
						/>
						<Link
							href={
								deviceStore === "app_store"
									? COMPANY.APP_STORE_URL
									: deviceStore === "google_play"
										? COMPANY.PLAY_STORE_URL
										: i18n.locale === "en"
											? "/mobile"
											: `/${i18n.locale}/mobile`
							}
							onClick={() =>
								deviceStore
									? track("mobile_store_clicked", {
											store: deviceStore,
											source: "hero",
										})
									: track("mobile_page_clicked", { source: "hero" })
							}
							aria-label={t({
								message: "Paradev for iPhone, iPad, and Android",
							})}
							className="site-button site-button-secondary aspect-square px-0 min-[500px]:hidden"
						>
							{deviceStore === "google_play" ? (
								<FaGooglePlay aria-hidden className="size-4" />
							) : deviceStore === "app_store" ? (
								<FaApple aria-hidden className="size-5" />
							) : (
								<Smartphone aria-hidden className="size-4" />
							)}
						</Link>
						<Link
							href={
								i18n.locale === "en"
									? "/enterprise"
									: `/${i18n.locale}/enterprise`
							}
							onClick={() => track("contact_sales_clicked", { source: "hero" })}
							className="site-button site-button-secondary max-sm:px-3"
						>
							<Trans>Contact sales</Trans>
						</Link>
					</div>
				</div>
				<FactoryScene />
			</section>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
