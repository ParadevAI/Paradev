import type { InvoiceSummary } from "../types";

const DAY = 86_400;
const LATEST = Date.UTC(2026, 10, 1) / 1000;

const invoice = (
	months: number,
	overrides: Partial<InvoiceSummary> = {},
): InvoiceSummary => ({
	id: `in_fixture_${months}`,
	date: LATEST - months * 30 * DAY,
	status: "paid",
	isUnpaid: false,
	amountPaid: 54_000,
	amountDue: 0,
	currency: "usd",
	hostedInvoiceUrl: "https://example.com/invoice",
	purchase: { kind: "plan", planName: "Team", seats: 9 },
	...overrides,
});

export const INVOICES: InvoiceSummary[] = [
	invoice(0, {
		status: "open",
		isUnpaid: true,
		amountPaid: 0,
		amountDue: 54_000,
	}),
	invoice(1, { amountPaid: 6_000, purchase: { kind: "credits" } }),
	invoice(1.5, { amountPaid: 2_000, purchase: null }),
	invoice(1.75, {
		amountPaid: 4_000,
		purchase: null,
		description: "2x Pro seat",
	}),
	invoice(2, {
		amountPaid: 6_000,
		purchase: { kind: "plan", planName: "Team", seats: 1 },
	}),
	invoice(3, {
		amountPaid: 6_000,
		purchase: { kind: "plan", planName: "Pro", seats: 3 },
	}),
];

export const LONGEST_UNPAID: InvoiceSummary[] = [
	invoice(0, {
		status: "open",
		isUnpaid: true,
		amountPaid: 0,
		amountDue: 4_800_000,
		purchase: { kind: "plan", planName: "Team", seats: 120 },
	}),
	...INVOICES.slice(1),
];
