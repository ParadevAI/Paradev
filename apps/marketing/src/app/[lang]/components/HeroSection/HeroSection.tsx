"use client";

import { Trans } from "@lingui/react/macro";
import { ArrowDown, GitBranch } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { DownloadButton } from "../DownloadButton";
import { WaitlistModal } from "../WaitlistModal";

export function HeroSection() {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<section
			id="intro"
			className="relative scroll-mt-16 overflow-clip border-b border-white/10"
		>
			<div className="mx-auto grid max-w-7xl items-center px-5 pt-12 sm:px-8 md:grid-cols-[53%_47%] md:py-12 lg:py-14">
				<div className="relative z-10 md:pr-5">
					<div className="mb-5 flex items-center gap-2 font-mono text-xs font-medium uppercase tracking-[0.15em] text-[#ff9555] sm:mb-7">
						<GitBranch aria-hidden className="size-4" />
						<Trans>How it works</Trans>
					</div>
					<h1 className="text-[clamp(2.3rem,11.6vw,4rem)] leading-[1.03] font-[550] tracking-[-0.055em] text-balance wrap-anywhere md:text-[clamp(2.5rem,5.7vw,4.8rem)]">
						<Trans>
							From bug report{" "}
							<span className="block text-[#ff8642]">to pull request.</span>
						</Trans>
					</h1>
					<p
						id="hero-subheadline"
						className="mt-5 max-w-[31rem] text-base leading-relaxed text-pretty text-muted-foreground sm:mt-6 sm:text-lg lg:text-xl"
					>
						<Trans>
							Follow a real fix in Paradev, the open-source workspace for
							running Claude Code, Codex, and other coding agents in parallel.
						</Trans>
					</p>
					<div className="mt-7 flex flex-wrap items-center gap-2 sm:mt-9 sm:gap-3">
						<a
							href="#how-it-works"
							className="group inline-flex min-h-11 items-center gap-2 rounded-md bg-[#ff8642] px-2 min-[360px]:px-4 text-sm font-medium text-black transition-colors hover:bg-[#ff9d61] lg:min-h-[50px] lg:gap-3 lg:px-6 lg:text-base"
						>
							<Trans>Follow the fix</Trans>
							<ArrowDown
								aria-hidden
								className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-y-0.5"
							/>
						</a>
						<DownloadButton
							source="hero"
							className="min-h-11 max-w-full justify-center max-[360px]:px-2! md:max-lg:px-3! md:max-lg:py-2! md:max-lg:text-sm! rounded-md border border-white/20 bg-transparent! text-foreground! whitespace-normal! hover:bg-white/10! lg:min-h-12"
							onJoinWaitlist={() => setIsWaitlistOpen(true)}
						/>
					</div>
				</div>
				<div className="relative isolate mx-auto mt-3 w-full max-w-[24rem] md:mt-0 md:max-w-none">
					<div
						aria-hidden
						className="absolute -inset-16 -z-10 bg-[radial-gradient(circle,#ff985a35_1px,transparent_1px)] bg-size-[16px_16px] [mask-image:radial-gradient(ellipse_closest-side,black_32%,transparent)]"
					/>
					<Image
						src="/hero/link-bug.webp"
						alt=""
						width={280}
						height={222}
						unoptimized
						loading="eager"
						fetchPriority="high"
						className="w-full scale-110 [image-rendering:pixelated] lg:scale-125"
					/>
				</div>
			</div>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</section>
	);
}
