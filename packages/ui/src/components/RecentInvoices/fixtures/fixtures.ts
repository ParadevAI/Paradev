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
	total: 54_000,
	currency: "usd",
	hostedInvoiceUrl: "https://example.com/invoice",
	isCreditPurchase: false,
	planName: "Team",
	...overrides,
});

export const INVOICES: InvoiceSummary[] = [
	invoice(0, {
		status: "open",
		isUnpaid: true,
		amountPaid: 0,
		amountDue: 54_000,
	}),
	invoice(1, {
		amountPaid: 6_000,
		total: 6_000,
		isCreditPurchase: true,
	}),
	invoice(1.5, { amountPaid: 0, total: -18_953 }),
	invoice(1.75, { amountPaid: 0, total: 0, planName: "Pro (annual)" }),
	invoice(2, { amountPaid: 2_000, total: 2_000, planName: null }),
	invoice(3, { amountPaid: 6_000, total: 6_000, planName: "Pro" }),
];

export const LONGEST_UNPAID: InvoiceSummary[] = [
	invoice(0, {
		status: "open",
		isUnpaid: true,
		amountPaid: 0,
		amountDue: 4_800_000,
		total: 4_800_000,
		planName: "Enterprise (annual)",
	}),
	...INVOICES.slice(1),
];
