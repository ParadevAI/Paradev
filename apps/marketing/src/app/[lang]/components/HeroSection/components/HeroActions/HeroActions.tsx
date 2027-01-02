"use client";

import { COMPANY } from "@superset/shared/constants";
import { useState } from "react";
import { FaApple, FaGithub, FaGooglePlay } from "react-icons/fa";
import { DownloadButton } from "@/app/[lang]/components/DownloadButton";
import { WaitlistModal } from "@/app/[lang]/components/WaitlistModal";
import { track } from "@/lib/analytics";
import { useDeviceStore } from "./hooks/useDeviceStore";

const SECONDARY_CLASS =
	"flex h-12 items-center justify-center gap-2 whitespace-nowrap border border-border px-3.5 text-foreground text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-4 sm:text-base";

export function HeroActions() {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
	const deviceStore = useDeviceStore();
	const isAndroid = deviceStore === "google_play";

	return (
		<>
			<div className="grid grid-cols-2 gap-2 sm:flex sm:max-w-[25rem]">
				<DownloadButton
					source="hero"
					className="col-span-2 h-12 justify-center sm:flex-1"
					onJoinWaitlist={() => setIsWaitlistOpen(true)}
				/>
				<a
					href={COMPANY.GITHUB_URL}
					target="_blank"
					rel="noopener noreferrer"
					onClick={() => track("github_clicked", { source: "hero" })}
					className={`${SECONDARY_CLASS} max-sm:order-last ${deviceStore ? "sm:hidden" : ""}`}
				>
					<FaGithub aria-hidden="true" className="size-4 shrink-0" />
					GitHub
				</a>
				<a
					href={isAndroid ? COMPANY.PLAY_STORE_URL : COMPANY.APP_STORE_URL}
					target="_blank"
					rel="noopener noreferrer"
					onClick={() =>
						track("mobile_store_clicked", {
							store: deviceStore ?? "app_store",
							source: "hero",
						})
					}
					className={`${SECONDARY_CLASS} ${deviceStore ? "" : "sm:hidden"}`}
				>
					{isAndroid ? (
						<FaGooglePlay aria-hidden="true" className="size-4 shrink-0" />
					) : (
						<FaApple aria-hidden="true" className="size-4 shrink-0" />
					)}
					{isAndroid ? "Google Play" : "App Store"}
				</a>
			</div>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
