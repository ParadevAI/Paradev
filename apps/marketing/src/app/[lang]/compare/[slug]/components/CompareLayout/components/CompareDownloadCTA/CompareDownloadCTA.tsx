"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { useEffect, useState } from "react";
import { FaApple, FaGooglePlay } from "react-icons/fa";
import {
	HiMiniArrowDownTray,
	HiMiniClock,
	HiMiniEnvelope,
} from "react-icons/hi2";
import { DownloadLink } from "@/app/[lang]/components/DownloadLink";
import {
	isLinuxPlatform,
	Platform,
	usePlatform,
} from "@/app/[lang]/hooks/useOS";
import { track } from "@/lib/analytics";
import { type MobileStore, mobileStoreFor } from "./utils/mobileStoreFor";

export type CompareCTAPlacement = "hero" | "verdict" | "end";

interface CompareDownloadCTAProps {
	slug: string;
	placement: CompareCTAPlacement;
}

const downloadIcon = (
	<span className="relative size-4 overflow-hidden">
		<HiMiniArrowDownTray className="size-4 transition-transform duration-300 ease-out group-hover:translate-y-full" />
		<HiMiniArrowDownTray className="absolute inset-0 size-4 -translate-y-full transition-transform duration-300 ease-out group-hover:translate-y-0" />
	</span>
);

function DownloadLabel({ platform }: { platform: Platform }) {
	if (platform === Platform.Mobile) {
		return (
			<>
				<Trans>Email me a link</Trans>
				<HiMiniEnvelope className="size-4" />
			</>
		);
	}
	if (platform === Platform.Windows) {
		return (
			<>
				<Trans>Join Waitlist</Trans>
				<HiMiniClock className="size-4" />
			</>
		);
	}
	return (
		<>
			{isLinuxPlatform(platform) ? (
				<Trans>Download for Linux</Trans>
			) : (
				<Trans>Download for macOS</Trans>
			)}
			{downloadIcon}
		</>
	);
}

export function CompareDownloadCTA({
	slug,
	placement,
}: CompareDownloadCTAProps) {
	const { platform } = usePlatform();
	const [store, setStore] = useState<MobileStore | null>(null);

	useEffect(() => {
		setStore(mobileStoreFor(navigator.userAgent, navigator.maxTouchPoints));
	}, []);

	const isPhone = platform === Platform.Mobile;

	return (
		<div className="flex flex-col items-center gap-3">
			<div className="flex flex-wrap items-center justify-center gap-3">
				<DownloadLink
					source="compare"
					properties={{ slug, placement }}
					className="group inline-flex items-center gap-2 bg-foreground px-6 py-3 text-base text-background transition-colors hover:bg-brand hover:text-white"
				>
					<DownloadLabel platform={platform} />
				</DownloadLink>
				{store && (
					<a
						href={
							store === "app_store"
								? COMPANY.APP_STORE_URL
								: COMPANY.PLAY_STORE_URL
						}
						target="_blank"
						rel="noopener noreferrer"
						onClick={() =>
							track("mobile_store_clicked", {
								store,
								source: "compare",
								slug,
								placement,
							})
						}
						className="inline-flex items-center gap-2 border border-border px-6 py-3 text-base text-foreground transition-colors hover:bg-muted"
					>
						{store === "app_store" ? (
							<FaApple aria-hidden="true" className="size-4" />
						) : (
							<FaGooglePlay aria-hidden="true" className="size-4" />
						)}
						<Trans>Get the mobile app</Trans>
					</a>
				)}
			</div>
			<p className="text-sm text-muted-foreground">
				{isPhone ? (
					<Trans>
						The desktop app runs on macOS and Linux. We email you a link to open
						on your computer.
					</Trans>
				) : platform !== Platform.Windows ? (
					<Trans>
						For macOS on Apple Silicon and Intel, and Linux (AppImage).
					</Trans>
				) : (
					<Trans>The desktop app runs on macOS and Linux today.</Trans>
				)}
			</p>
		</div>
	);
}
