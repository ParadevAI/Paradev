/** One row of `billing.invoices`, as the API returns it. */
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
}
