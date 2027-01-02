"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { useState } from "react";
import { DownloadButton } from "@/app/[lang]/components/DownloadButton";
import { LocaleLink } from "@/app/[lang]/components/LocaleLink";
import { WaitlistModal } from "@/app/[lang]/components/WaitlistModal";
import { track } from "@/lib/analytics";
import { useDeviceStore } from "./hooks/useDeviceStore";

const LINK_CLASS =
	"py-1 text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground";

export function OpeningActions() {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
	const deviceStore = useDeviceStore();

	return (
		<div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4 lg:mt-9">
			<DownloadButton
				source="hero"
				onJoinWaitlist={() => setIsWaitlistOpen(true)}
			/>
			<a
				href={COMPANY.GITHUB_URL}
				target="_blank"
				rel="noopener noreferrer"
				onClick={() => track("github_clicked", { source: "hero" })}
				className={LINK_CLASS}
			>
				<Trans>View on GitHub</Trans>
			</a>
			<LocaleLink
				href={deviceStore?.url ?? "/mobile"}
				onClick={() =>
					deviceStore
						? track("mobile_store_clicked", {
								store: deviceStore.id,
								source: "hero",
							})
						: track("mobile_page_clicked", { source: "hero" })
				}
				className={LINK_CLASS}
			>
				<Trans>Get the mobile app</Trans>
			</LocaleLink>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</div>
	);
}
