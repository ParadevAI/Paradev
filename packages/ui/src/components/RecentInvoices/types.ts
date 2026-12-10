import type { InvoicePurchase } from "@superset/shared/billing";

export interface InvoiceSummary {
	id: string | undefined;
	/** Unix seconds. */
	date: number;
	status: string | null;
	isUnpaid: boolean;
	amountPaid: number;
	amountDue: number;
	currency: string;
	hostedInvoiceUrl: string | null | undefined;
	purchase: InvoicePurchase | null;
}
