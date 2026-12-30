"use client";

import { Trans } from "@lingui/react/macro";
import { useRouter } from "next/navigation";
import {
	HiMiniArrowDownTray,
	HiMiniArrowRight,
	HiMiniClock,
	HiMiniEnvelope,
} from "react-icons/hi2";
import { type DownloadSource, track } from "@/lib/analytics";
import { isMacPlatform, Platform, usePlatform } from "../../hooks/useOS";

interface DownloadButtonProps {
	size?: "sm" | "md";
	className?: string;
	source?: DownloadSource;
	onJoinWaitlist?: () => void;
	signInUrl?: string;
}

const INTERSTITIAL_PATH = "/download";

export function DownloadButton({
	size = "md",
	className = "",
	source,
	onJoinWaitlist,
	signInUrl,
}: DownloadButtonProps) {
	const router = useRouter();
	const { platform } = usePlatform();

	const buttonClasses = `group site-button shrink-0 whitespace-nowrap ${size === "sm" ? "site-button-small" : "max-sm:px-3"} ${className}`;

	// slide-through swap: arrow exits below while a clone drops in from above
	const downloadIcon = (
		<span className="relative size-3.5 overflow-hidden">
			<HiMiniArrowDownTray className="size-3.5 motion-safe:transition-transform duration-300 ease-out group-hover:translate-y-full" />
			<HiMiniArrowDownTray className="absolute inset-0 size-3.5 -translate-y-full motion-safe:transition-transform duration-300 ease-out group-hover:translate-y-0" />
		</span>
	);

	const goToInterstitial = () => {
		track("download_clicked", { platform, source });
		router.push(INTERSTITIAL_PATH);
	};

	if (platform === Platform.Mobile) {
		return (
			<button
				type="button"
				className={buttonClasses}
				onClick={goToInterstitial}
			>
				<Trans>Email me a link</Trans>
				<HiMiniEnvelope className="size-3.5" />
			</button>
		);
	}

	if (isMacPlatform(platform) || platform === Platform.Unknown) {
		return (
			<button
				type="button"
				className={buttonClasses}
				onClick={goToInterstitial}
			>
				<span className="hidden sm:inline">
					<Trans>Download for macOS</Trans>
				</span>
				<span className="sm:hidden">
					<Trans>Download</Trans>
				</span>
				{downloadIcon}
			</button>
		);
	}

	if (platform === Platform.Linux) {
		return (
			<button
				type="button"
				className={buttonClasses}
				onClick={goToInterstitial}
			>
				<span className="hidden sm:inline">
					<Trans>Download for Linux</Trans>
				</span>
				<span className="sm:hidden">
					<Trans>Download</Trans>
				</span>
				{downloadIcon}
			</button>
		);
	}

	if (signInUrl) {
		return (
			<a
				href={signInUrl}
				className={buttonClasses}
				onClick={() => track("sign_in_clicked", { platform, source })}
			>
				<Trans>Sign in</Trans>
				<HiMiniArrowRight className="size-3.5" />
			</a>
		);
	}

	return (
		<button
			type="button"
			className={buttonClasses}
			onClick={() => {
				track("waitlist_clicked");
				onJoinWaitlist?.();
			}}
		>
			<Trans>Join Waitlist</Trans>
			<HiMiniClock className="size-3.5" />
		</button>
	);
}
