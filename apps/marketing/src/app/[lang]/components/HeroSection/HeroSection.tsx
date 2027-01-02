"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import Image from "next/image";
import { useEffect, useState } from "react";
import { FaApple, FaGithub, FaGooglePlay } from "react-icons/fa";
import {
	LuArrowUpRight,
	LuMousePointerClick,
	LuSmartphone,
} from "react-icons/lu";
import { track } from "@/lib/analytics";
import { type MobileStore, mobileStoreFor } from "../../utils/mobileStoreFor";
import { DownloadButton } from "../DownloadButton";
import { LocaleLink } from "../LocaleLink";
import { TrackedLink } from "../TrackedLink";
import { WaitlistModal } from "../WaitlistModal";
import { WorkspacePreview } from "./components/WorkspacePreview";

export function HeroSection() {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
	const [deviceStore, setDeviceStore] = useState<MobileStore | null>(null);

	useEffect(() => {
		setDeviceStore(
			mobileStoreFor(navigator.userAgent, navigator.maxTouchPoints),
		);
	}, []);

	const StoreIcon =
		deviceStore === "app_store"
			? FaApple
			: deviceStore === "google_play"
				? FaGooglePlay
				: LuSmartphone;

	return (
		<div>
			<div className="relative isolate overflow-hidden">
				<div className="absolute inset-x-0 bottom-0 -z-10 h-[75vw] max-h-full sm:h-[52vw] md:h-[clamp(27rem,41.67vw,40rem)] md:[mask-image:linear-gradient(to_right,transparent_10%,black_60%)]">
					<Image
						src="/hero/lookout.webp"
						alt=""
						fill
						preload
						unoptimized
						className="object-cover object-[87%_bottom] [image-rendering:pixelated] md:object-[65%_center] md:[mask-image:linear-gradient(transparent,black_14%,black_92%,transparent)]"
					/>
				</div>
				<div className="mx-auto max-w-[1224px] px-5 pt-7 pb-[70vw] sm:px-8 sm:pb-[46vw] md:pt-14 md:pb-28 lg:pt-16 lg:pb-32">
					<TrackedLink
						href={COMPANY.GITHUB_URL}
						event="github_clicked"
						properties={{ source: "hero" }}
						target="_blank"
						rel="noopener noreferrer"
						className="inline-flex min-h-8 items-center gap-2 [font-family:ui-monospace,monospace] text-xs uppercase tracking-widest text-muted-foreground hover:text-foreground focus-visible:outline-brand-light"
					>
						<FaGithub aria-hidden className="size-4" />
						<Trans>Open Source</Trans>
						<LuArrowUpRight aria-hidden className="size-4" />
					</TrackedLink>
					<h1 className="mt-4 text-balance text-[clamp(2.125rem,11vw,4.5rem)] font-medium leading-[1.03] tracking-[-0.055em] [overflow-wrap:anywhere] md:max-w-[58%] md:text-[clamp(2.75rem,5.3vw,4.75rem)]">
						<Trans>
							Run coding agents{" "}
							<span className="block text-[#ff985d]">in parallel.</span>
						</Trans>
					</h1>
					<p
						id="hero-subheadline"
						className="mt-5 max-w-[32rem] text-balance [font-family:system-ui] text-base leading-relaxed text-neutral-300 md:w-[49%] lg:text-[1.1875rem] lg:leading-relaxed"
					>
						<Trans>
							Use Claude Code, Codex, or any CLI agent. Paradev gives each task
							its own Git worktree and branch.
						</Trans>
					</p>
					<div className="mt-7 flex flex-wrap items-stretch gap-2 sm:gap-3">
						<DownloadButton
							source="hero"
							className="min-h-11 w-[9.5rem] max-w-full justify-center rounded-md bg-[#ff985d]! font-medium! text-[#201006]! whitespace-normal! hover:bg-[#ffad7c]! focus-visible:outline-brand-light sm:min-h-12 sm:w-64 sm:justify-between sm:px-4.5! sm:text-left sm:text-[15px]!"
							onJoinWaitlist={() => setIsWaitlistOpen(true)}
						/>
						<LocaleLink
							href={
								deviceStore === "app_store"
									? COMPANY.APP_STORE_URL
									: deviceStore === "google_play"
										? COMPANY.PLAY_STORE_URL
										: "/mobile"
							}
							onClick={() =>
								deviceStore
									? track("mobile_store_clicked", {
											store: deviceStore,
											source: "hero",
										})
									: track("mobile_page_clicked", { source: "hero" })
							}
							className="inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-white/20 bg-neutral-900 px-3 py-2 text-sm transition-colors hover:bg-neutral-800 focus-visible:outline-brand-light sm:px-5 sm:text-base"
						>
							<StoreIcon aria-hidden className="size-4 shrink-0" />
							<span className="sm:hidden">
								<Trans>Mobile</Trans>
							</span>
							<span className="hidden sm:inline">
								<Trans>Get the mobile app</Trans>
							</span>
						</LocaleLink>
					</div>
				</div>
			</div>
			<figure
				id="how-it-works"
				className="relative mx-auto -mt-5 max-w-[1224px] scroll-mt-20 px-4 sm:-mt-10 sm:px-8 lg:-mt-14"
			>
				<WorkspacePreview />
				<figcaption className="mt-5 flex items-center justify-center gap-2 text-sm text-muted-foreground">
					<LuMousePointerClick
						aria-hidden
						className="size-4 shrink-0 text-brand-light"
					/>
					<Trans>Select a task to see its branch and diff.</Trans>
				</figcaption>
			</figure>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</div>
	);
}
