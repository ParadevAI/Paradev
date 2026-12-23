"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { useFormat } from "@superset/i18n/react";

export type LimitAction =
	| { kind: "buy" }
	| { kind: "upgrade"; planName: string }
	| null;

interface LimitReachedMessageProps {
	/** `resetsAt` from `billing.cloudUsage`. */
	resetsAt: string | null;
	isOwner: boolean;
	/** Buy credits where the plan sells a pack, else the next plan with one; null when neither is offered. */
	action: LimitAction;
}

export function LimitReachedMessage({
	resetsAt,
	isOwner,
	action,
}: LimitReachedMessageProps) {
	const { t } = useLingui();
	const { formatDate } = useFormat();
	const date = resetsAt && formatDate(new Date(resetsAt));
	const planName = action?.kind === "upgrade" ? action.planName : "";
	let message: string;
	if (!action) {
		message = date
			? t`Cloud workspaces can't start until the allowance resets on ${date}.`
			: t`Cloud workspaces can't start.`;
	} else if (isOwner && action.kind === "buy") {
		message = date
			? t`Cloud workspaces can't start until the allowance resets on ${date}, or until you buy credits.`
			: t`Cloud workspaces can't start until you buy credits.`;
	} else if (isOwner) {
		message = date
			? t`Cloud workspaces can't start until the allowance resets on ${date}, or until you upgrade to ${planName}.`
			: t`Cloud workspaces can't start until you upgrade to ${planName}.`;
	} else if (action.kind === "buy") {
		message = date
			? t`Cloud workspaces can't start until the allowance resets on ${date}. Ask an owner to buy credits.`
			: t`Cloud workspaces can't start. Ask an owner to buy credits.`;
	} else {
		message = date
			? t`Cloud workspaces can't start until the allowance resets on ${date}. Ask an owner to upgrade to ${planName}.`
			: t`Cloud workspaces can't start. Ask an owner to upgrade to ${planName}.`;
	}
	return (
		<span>
			<span className="font-medium">
				<Trans>Cloud allowance used up.</Trans>
			</span>{" "}
			{message}
		</span>
	);
}
