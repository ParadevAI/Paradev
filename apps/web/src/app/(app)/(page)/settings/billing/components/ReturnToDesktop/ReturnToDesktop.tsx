"use client";

import { Trans } from "@lingui/react/macro";
import { BRAND } from "@superset/shared/brand";
import { Button } from "@superset/ui/button";
import { useEffect, useState } from "react";
import { withoutDesktopParams } from "./utils/withoutDesktopParams";

const HAND_OFF_DELAY_MS = 2500;

export function ReturnToDesktop({ url }: { url: string }) {
	const appName = BRAND.NAME;
	const [status, setStatus] = useState<"opening" | "opened" | "not-opened">(
		"opening",
	);

	useEffect(() => {
		window.location.href = url;
		window.history.replaceState(
			null,
			"",
			withoutDesktopParams(window.location),
		);

		const markOpened = () => setStatus("opened");
		const timer = window.setTimeout(() => {
			setStatus((current) =>
				current === "opening" && document.hasFocus() ? "not-opened" : current,
			);
		}, HAND_OFF_DELAY_MS);
		window.addEventListener("blur", markOpened);
		return () => {
			window.clearTimeout(timer);
			window.removeEventListener("blur", markOpened);
		};
	}, [url]);

	return (
		<>
			<p className="text-sm text-muted-foreground">
				{status === "opened" ? (
					<Trans>You can close this tab.</Trans>
				) : status === "not-opened" ? (
					<Trans>Didn't open? Use the link below.</Trans>
				) : (
					<Trans>Opening {appName}…</Trans>
				)}
			</p>
			<Button className="mt-1" asChild>
				<a href={url}>
					<Trans>Open {appName}</Trans>
				</a>
			</Button>
		</>
	);
}
