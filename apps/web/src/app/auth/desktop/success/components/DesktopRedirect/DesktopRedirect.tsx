"use client";

import { Trans } from "@lingui/react/macro";
import { BRAND } from "@superset/shared/brand";
import { Button } from "@superset/ui/button";
import { useEffect, useState } from "react";
import type { DesktopHandOff } from "../../actions/finishDesktopSignIn";
import { DesktopAuthCard } from "../DesktopAuthCard";
import { DrawnCheck } from "./components/DrawnCheck";

const HAND_OFF_DELAY_MS = 2500;

type Status =
	| "ready"
	| "retry"
	| "finishing"
	| "failed"
	| "opening"
	| "opened"
	| "not-opened";

export function DesktopRedirect({
	email,
	finish,
}: {
	email: string;
	finish: () => Promise<DesktopHandOff | null>;
}) {
	const [status, setStatus] = useState<Status>("ready");
	const [target, setTarget] = useState<string>();
	const appName = BRAND.NAME;

	const open = async () => {
		setStatus("finishing");
		let handOff: DesktopHandOff | null;
		try {
			handOff = await finish();
		} catch (error) {
			console.error("Failed to finish desktop sign-in:", error);
			setStatus("retry");
			return;
		}
		if (!handOff) {
			setStatus("failed");
			return;
		}
		setTarget(handOff.localCallbackUrl ?? handOff.url);
		setStatus("opening");
	};

	useEffect(() => {
		if (!target) return;
		// Full-page navigation, not fetch: browsers block mixed-content subresources, not navigations.
		window.location.href = target;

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
	}, [target]);

	if (status === "failed") {
		return (
			<DesktopAuthCard
				title={<Trans>Sign-in didn't finish</Trans>}
				description={<Trans>Go back to {appName} and sign in again.</Trans>}
			/>
		);
	}

	if (status === "ready" || status === "retry" || status === "finishing") {
		return (
			<DesktopAuthCard
				title={<Trans>Finish signing in to {appName}</Trans>}
				description={
					status === "retry" ? (
						<Trans>Something went wrong. Please try again.</Trans>
					) : (
						<Trans>
							Signed in as {email}. Continue only if you started this sign-in
							from {appName}.
						</Trans>
					)
				}
			>
				<Button disabled={status === "finishing"} onClick={open}>
					<Trans>Open {appName}</Trans>
				</Button>
			</DesktopAuthCard>
		);
	}

	return (
		<DesktopAuthCard
			title={
				<span className="inline-flex items-center gap-2">
					<DrawnCheck />
					<Trans>You're signed in</Trans>
				</span>
			}
			description={
				<span
					key={status}
					className="animate-in fade-in-0 duration-200 motion-reduce:animate-none"
				>
					{status === "opened" ? (
						<Trans>You can close this tab.</Trans>
					) : status === "not-opened" ? (
						<Trans>Didn't open? Use the link below.</Trans>
					) : (
						<Trans>Opening {appName}…</Trans>
					)}
				</span>
			}
		>
			<a
				href={target}
				className="text-sm text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
			>
				<Trans>Open {appName}</Trans>
			</a>
		</DesktopAuthCard>
	);
}
