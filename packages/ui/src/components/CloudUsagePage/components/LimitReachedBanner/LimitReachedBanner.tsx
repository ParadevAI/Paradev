"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";
import { Alert, AlertDescription, AlertTitle } from "../../../ui/alert";

interface LimitReachedBannerProps {
	/** `resetsAt` from `billing.cloudUsage`. */
	resetsAt: string | null;
	/** Whether the viewer can buy credits; null when the plan sells none. */
	canBuy: boolean | null;
}

export function LimitReachedBanner({
	resetsAt,
	canBuy,
}: LimitReachedBannerProps) {
	const { t } = useLingui();
	const { formatDate } = useFormat();
	const date = resetsAt && formatDate(new Date(resetsAt));
	let message: string;
	if (canBuy === true && date) {
		message = t`Cloud workspaces can't start until the allowance resets on ${date}, or until you buy credits.`;
	} else if (canBuy === true) {
		message = t`Cloud workspaces can't start until you buy credits.`;
	} else if (canBuy === false && date) {
		message = t`Cloud workspaces can't start until the allowance resets on ${date}. Ask an owner to buy credits.`;
	} else if (canBuy === false) {
		message = t`Cloud workspaces can't start. Ask an owner to buy credits.`;
	} else if (date) {
		message = t`Cloud workspaces can't start until the allowance resets on ${date}.`;
	} else {
		message = t`Cloud workspaces can't start.`;
	}
	return (
		<Alert variant="destructive">
			<AlertTitle>
				<Trans>Cloud allowance used up</Trans>
			</AlertTitle>
			<AlertDescription>{message}</AlertDescription>
		</Alert>
	);
}
