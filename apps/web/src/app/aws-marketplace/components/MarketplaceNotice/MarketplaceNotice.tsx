"use client";

import { Trans } from "@lingui/react/macro";
import { COMPANY } from "@superset/shared/constants";
import type { ReactNode } from "react";

interface MarketplaceNoticeProps {
	title: string;
	description: string;
	children?: ReactNode;
}

export function MarketplaceNotice({
	title,
	description,
	children,
}: MarketplaceNoticeProps) {
	const supportEmail = COMPANY.SUPPORT_EMAIL;

	return (
		<div className="flex min-h-screen items-center justify-center p-4">
			<div className="w-full max-w-md space-y-6 text-center">
				<div className="space-y-3">
					<h1 className="text-2xl font-semibold">{title}</h1>
					<p className="text-muted-foreground">{description}</p>
				</div>
				{children}
				<p className="text-sm text-muted-foreground">
					<Trans>
						Need help? Email{" "}
						<a
							className="underline underline-offset-4 hover:text-foreground"
							href={COMPANY.MAIL_TO}
						>
							{supportEmail}
						</a>
						.
					</Trans>
				</p>
			</div>
		</div>
	);
}
