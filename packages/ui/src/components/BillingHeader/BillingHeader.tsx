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
			<div className="flex flex-wrap items-center justify-between gap-x-4 text-sm text-muted-foreground">
				<p>
					<Trans>
						Questions about billing?{" "}
						<button
							type="button"
							onClick={onContact}
							className="text-foreground underline-offset-4 hover:underline"
						>
							Contact us
						</button>
					</Trans>
				</p>
				<div className="-mr-3 ml-auto">{plansLink}</div>
			</div>
		</header>
	);
}
