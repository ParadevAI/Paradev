export interface PayerTotals {
	own: number;
	company: number;
	paradev: number;
}

/** Groups the router's payer keys into the member's own accounts, company keys and Paradev. */
export function payerTotals(byPaidBy: Record<string, number>): PayerTotals {
	const value = (key: string) => byPaidBy[key] ?? 0;
	return {
		own: value("subscription") + value("personal_key"),
		company: value("byok"),
		paradev: value("router"),
	};
}
