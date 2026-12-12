"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { useState } from "react";
import { FaGithub } from "react-icons/fa";
import { track } from "@/lib/analytics";
import { DownloadButton } from "../../../DownloadButton";
import { WaitlistModal } from "../../../WaitlistModal";

export function CTASection() {
	const { t } = useLingui();
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<>
			<section className="w-full bg-[url(/vision/grass.png)] bg-bottom bg-no-repeat bg-size-[max(100%,54rem)_auto] pt-16 pb-[max(10rem,16vw)] sm:pt-24">
				<div className="max-w-7xl mx-auto px-6 sm:px-8 flex flex-col items-center text-center">
					<h2 className="display-heading mb-8 text-foreground">
						<Trans comment="Footer call to action. Use the natural idiom for clearing a work backlog fast, not a literal translation of “smash”.">
							Smash your backlog.
						</Trans>
					</h2>
					<div className="flex flex-wrap items-center justify-center gap-2">
						<DownloadButton
							source="footer"
							onJoinWaitlist={() => setIsWaitlistOpen(true)}
						/>
						<button
							type="button"
							className="site-button site-button-secondary"
							onClick={() => {
								track("github_clicked", { source: "cta_section" });
								window.open(
									COMPANY.GITHUB_URL,
									"_blank",
									"noopener,noreferrer",
								);
							}}
							aria-label={t({
								message: "Star on GitHub",
							})}
						>
							<Trans>Star on GitHub</Trans>
							<FaGithub className="size-4" />
						</button>
					</div>
				</div>
			</section>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</>
	);
}
