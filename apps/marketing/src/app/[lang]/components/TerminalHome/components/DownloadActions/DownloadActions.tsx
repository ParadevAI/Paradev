"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import { useState } from "react";
import { FaGithub } from "react-icons/fa";
import { DownloadButton } from "../../../DownloadButton";
import { TrackedLink } from "../../../TrackedLink";
import { WaitlistModal } from "../../../WaitlistModal";

interface DownloadActionsProps {
	source: "hero" | "footer";
}

export function DownloadActions({ source }: DownloadActionsProps) {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);

	return (
		<div className="flex flex-wrap items-center gap-x-5 gap-y-3">
			<div className="flex flex-wrap items-center gap-2 sm:gap-3">
				<DownloadButton
					source={source}
					onJoinWaitlist={() => setIsWaitlistOpen(true)}
					className="h-11 font-medium sm:px-5 sm:text-sm"
				/>
				<TrackedLink
					href={COMPANY.GITHUB_URL}
					event="github_clicked"
					properties={{ source }}
					target="_blank"
					rel="noopener noreferrer"
					className="flex h-11 items-center gap-2 border border-(color:--tty-line) px-3 text-foreground text-sm transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2 sm:px-5"
				>
					<FaGithub aria-hidden="true" className="size-4" />
					<span className="sm:hidden">GitHub</span>
					<span className="max-sm:hidden">
						<Trans>View on GitHub</Trans>
					</span>
				</TrackedLink>
			</div>
			<p className="text-(color:--tty-dim) text-xs leading-5">
				<Trans>Free for one user. macOS and Linux.</Trans>
			</p>
			<WaitlistModal
				isOpen={isWaitlistOpen}
				onClose={() => setIsWaitlistOpen(false)}
			/>
		</div>
	);
}
