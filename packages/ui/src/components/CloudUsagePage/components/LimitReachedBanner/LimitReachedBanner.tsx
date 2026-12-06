"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Alert, AlertDescription, AlertTitle } from "../../../ui/alert";

interface LimitReachedBannerProps {
	/** `resetsAt` from `billing.cloudUsage`. */
	resetsAt: string | null;
	/** Who can buy credits to start workspaces again; null when the plan sells none. */
	buyer: "viewer" | "owner" | null;
}

export function LimitReachedBanner({
	resetsAt,
	buyer,
}: LimitReachedBannerProps) {
	const { t } = useLingui();
	const { formatDate } = useFormat();
	const date = resetsAt && formatDate(new Date(resetsAt));
	const message =
		buyer === "viewer"
			? date
				? t`Cloud workspaces can't start until the allowance resets on ${date}, or until you buy credits.`
				: t`Cloud workspaces can't start until you buy credits.`
			: buyer === "owner"
				? date
					? t`Cloud workspaces can't start until the allowance resets on ${date}. Ask an owner to buy credits.`
					: t`Cloud workspaces can't start. Ask an owner to buy credits.`
				: date
					? t`Cloud workspaces can't start until the allowance resets on ${date}.`
					: t`Cloud workspaces can't start.`;
	return (
		<Alert variant="destructive">
			<AlertTitle>
				<Trans>Cloud allowance used up</Trans>
			</AlertTitle>
			<AlertDescription>{message}</AlertDescription>
		</Alert>
	);
}
