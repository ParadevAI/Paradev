import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

interface BillingHeaderProps {
	onContact: () => void;
	plansLink: ReactNode;
}

export function BillingHeader({ onContact, plansLink }: BillingHeaderProps) {
	return (
		<header className="space-y-1">
			<h2 className="text-xl font-semibold">
				<Trans>Billing</Trans>
			</h2>
			<div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
				<p className="min-w-0">
					<span className="whitespace-nowrap">
						<Trans>Billing questions?</Trans>
					</span>{" "}
					<button
						type="button"
						onClick={onContact}
						className="whitespace-nowrap text-foreground underline-offset-4 hover:underline"
					>
						<Trans>Contact us</Trans>
					</button>
				</p>
				<div className="-mr-3 shrink-0">{plansLink}</div>
			</div>
		</header>
	);
}
