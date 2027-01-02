"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { ArrowUpRight, Smartphone } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { FaApple, FaGithub, FaGooglePlay } from "react-icons/fa";
import { type MobileStore, mobileStoreFor } from "../../utils/mobileStoreFor";
import { DownloadButton } from "../DownloadButton";
import { TrackedLink } from "../TrackedLink";
import { WaitlistModal } from "../WaitlistModal";
import styles from "./HeroSection.module.css";

export function HeroSection() {
	const { t } = useLingui();
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
	const [deviceStore, setDeviceStore] = useState<MobileStore | null>(null);

	useEffect(() => {
		setDeviceStore(
			mobileStoreFor(navigator.userAgent, navigator.maxTouchPoints),
		);
	}, []);

	return (
		<section className={styles.hero}>
			<picture className="pointer-events-none absolute inset-x-0 bottom-0 -z-10">
				<source
					media="(max-width: 40rem)"
					srcSet="/images/woods-mobile.webp"
					width={840}
					height={452}
				/>
				<Image
					src="/images/woods.webp"
					width={2400}
					height={592}
					alt=""
					loading="eager"
					fetchPriority="high"
					unoptimized
					className="h-auto w-full"
				/>
			</picture>
			<h1>
				<Trans>
					Give every agent <em>its own branch.</em>
				</Trans>
			</h1>
			<p
				id="hero-subheadline"
				className="mx-auto mt-5 max-w-[35rem] text-balance text-lg leading-snug tracking-tight text-muted-foreground sm:text-xl"
			>
				<Trans>
					Paradev is an open-source workspace for running Claude Code, Codex,
					and other coding agents in parallel.
				</Trans>
			</p>
			<div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:gap-5">
				<DownloadButton
					className="min-h-12 max-w-full justify-center rounded-lg whitespace-normal!"
					source="hero"
					onJoinWaitlist={() => setIsWaitlistOpen(true)}
				/>
				<div className="flex items-center gap-3">
					<TrackedLink
						href={COMPANY.GITHUB_URL}
						target="_blank"
						rel="noopener noreferrer"
						event="github_clicked"
						properties={{ source: "hero" }}
						aria-label={t({ message: "View on GitHub" })}
						className="flex h-12 min-w-12 items-center justify-center gap-2 rounded-lg border border-border transition-colors hover:text-brand sm:border-0 sm:px-2"
					>
						<FaGithub aria-hidden="true" className="size-5" />
						<span className="hidden sm:inline">
							<Trans>View on GitHub</Trans>
						</span>
						<ArrowUpRight
							aria-hidden="true"
							className="hidden size-4 sm:block"
						/>
					</TrackedLink>
					<TrackedLink
						href={
							deviceStore === "app_store"
								? COMPANY.APP_STORE_URL
								: deviceStore === "google_play"
									? COMPANY.PLAY_STORE_URL
									: "/mobile"
						}
						event={deviceStore ? "mobile_store_clicked" : "mobile_page_clicked"}
						properties={
							deviceStore
								? { store: deviceStore, source: "hero" }
								: { source: "hero" }
						}
						aria-label={t({ message: "Paradev for iPhone, iPad, and Android" })}
						className={`flex size-12 items-center justify-center rounded-lg border border-border transition-colors hover:text-brand ${deviceStore ? "" : "sm:hidden"}`}
					>
						{deviceStore === "app_store" ? (
							<FaApple aria-hidden="true" className="size-5" />
						) : deviceStore === "google_play" ? (
							<FaGooglePlay aria-hidden="true" className="size-4" />
						) : (
							<Smartphone aria-hidden="true" className="size-5" />
						)}
					</TrackedLink>
				</div>
			</div>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</section>
	);
}
