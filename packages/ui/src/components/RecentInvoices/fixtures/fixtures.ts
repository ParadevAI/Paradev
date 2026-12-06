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
	amountPaid: 12_000,
	amountDue: 0,
	currency: "usd",
	hostedInvoiceUrl: "https://example.com/invoice",
	...overrides,
});

export const INVOICES: InvoiceSummary[] = [
	invoice(0, {
		status: "open",
		isUnpaid: true,
		amountPaid: 0,
		amountDue: 12_000,
	}),
	invoice(1),
	invoice(2, { amountPaid: 9_000 }),
	invoice(3, { amountPaid: 9_000 }),
];
