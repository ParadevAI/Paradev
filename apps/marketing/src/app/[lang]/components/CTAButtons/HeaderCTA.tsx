"use client";

import { Trans } from "@lingui/react/macro";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DownloadButton } from "../DownloadButton";
import { WaitlistModal } from "../WaitlistModal";

interface HeaderCTAProps {
	isLoggedIn: boolean;
	dashboardUrl: string;
}

export function HeaderCTA({ isLoggedIn, dashboardUrl }: HeaderCTAProps) {
	const [isWaitlistOpen, setIsWaitlistOpen] = useState(false);
	const portalRef = useRef<HTMLElement | null>(null);

	useEffect(() => {
		portalRef.current = document.body;
	}, []);

	const dashboardLink = isLoggedIn && (
		<a
			href={dashboardUrl}
			className="px-1 py-2 text-sm font-medium text-center whitespace-nowrap text-muted-foreground transition-colors hover:border-foreground/40 hover:text-foreground"
		>
			<Trans>Dashboard</Trans>
		</a>
	);

	const waitlistModal = portalRef.current
		? createPortal(
				<WaitlistModal
					isOpen={isWaitlistOpen}
					onClose={() => setIsWaitlistOpen(false)}
				/>,
				portalRef.current,
			)
		: null;

	return (
		<>
			{dashboardLink}
			<DownloadButton
				source="header"
				size="sm"
				onJoinWaitlist={() => setIsWaitlistOpen(true)}
			/>
			{waitlistModal}
		</>
	);
}
