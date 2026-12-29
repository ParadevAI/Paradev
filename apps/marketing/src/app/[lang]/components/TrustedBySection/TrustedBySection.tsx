"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { Pause, Play } from "lucide-react";
import { useState } from "react";
import { LogoMarquee } from "../LogoMarquee";

export function TrustedBySection() {
	const { t } = useLingui();
	const [paused, setPaused] = useState(false);
	const label = paused
		? t({ message: "Play the animation" })
		: t({ message: "Pause the animation" });

	return (
		<section className="mx-auto w-full max-w-7xl px-5 pt-7 sm:px-8 sm:pt-6">
			<h2 className="mb-3 text-sm text-muted-foreground">
				<Trans>Trusted by builders from</Trans>
			</h2>
			<div className="flex items-center gap-3 border-b border-border pb-7">
				<div className="min-w-0 flex-1">
					<LogoMarquee paused={paused} />
				</div>
				<button
					type="button"
					onClick={() => setPaused(!paused)}
					aria-label={label}
					title={label}
					className="grid size-9 shrink-0 place-content-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-brand pointer-coarse:size-11 motion-reduce:hidden"
				>
					{paused ? (
						<Play aria-hidden className="size-3.5 fill-current" />
					) : (
						<Pause aria-hidden className="size-3.5" />
					)}
				</button>
			</div>
		</section>
	);
}
