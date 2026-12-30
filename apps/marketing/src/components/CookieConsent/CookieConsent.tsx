"use client";

import { Trans } from "@lingui/react/macro";

import { AnimatePresence, m } from "framer-motion";
import Link from "next/link";
import { useEffect, useState } from "react";
import { acceptTracking, declineTracking } from "@/lib/analytics/choice";
import {
	type ConsentChoice,
	readConsentChoice,
	readConsentRegion,
} from "@/lib/analytics/consent";
import type { ConsentRegion } from "@/lib/analytics/consent-region";
import { OPEN_COOKIE_SETTINGS_EVENT } from "./constants";

function storedChoice(): ConsentChoice | null {
	try {
		return readConsentChoice();
	} catch {
		return null;
	}
}

export function CookieConsent() {
	const [showBanner, setShowBanner] = useState(false);
	const [region, setRegion] = useState<ConsentRegion>("opt-in");

	useEffect(() => {
		setRegion(readConsentRegion());
		if (storedChoice() === null) setShowBanner(true);
		const open = () => setShowBanner(true);
		window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
		return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
	}, []);

	const handleAccept = () => {
		setShowBanner(false);
		acceptTracking();
	};

	const handleDecline = () => {
		declineTracking();
		setShowBanner(false);
	};

	return (
		<AnimatePresence>
			{showBanner && (
				<m.div
					initial={{ y: 20, opacity: 0 }}
					animate={{ y: 0, opacity: 1 }}
					exit={{ y: 20, opacity: 0 }}
					transition={{ type: "spring", damping: 25, stiffness: 300 }}
					className="fixed inset-x-2 bottom-2 z-50 flex flex-col items-center gap-3 rounded-2xl sm:flex-row sm:gap-4 border border-border bg-card px-4 py-3.5 shadow-[0_4px_24px_#1c211414] sm:inset-x-auto sm:bottom-4 sm:left-4 sm:max-w-lg"
				>
					<p className="min-w-0 flex-1 text-xs leading-snug text-muted-foreground">
						<Trans>
							You decide on cookies and ad measurement; anonymous usage
							statistics without cookies continue either way.
						</Trans>{" "}
						<Link
							href="/privacy"
							className="whitespace-nowrap text-foreground underline underline-offset-2"
						>
							<Trans>Privacy policy</Trans>
						</Link>
					</p>
					<div className="flex shrink-0 gap-2 max-sm:w-full max-sm:[&>button]:flex-1">
						<button
							type="button"
							className="site-button site-button-secondary site-button-small"
							onClick={handleDecline}
						>
							{region === "opt-in" ? (
								<Trans>Decline</Trans>
							) : (
								<Trans>Opt-out</Trans>
							)}
						</button>
						<button
							type="button"
							className="site-button site-button-secondary site-button-small"
							onClick={handleAccept}
						>
							<Trans>Accept</Trans>
						</button>
					</div>
				</m.div>
			)}
		</AnimatePresence>
	);
}
