export interface InvoiceSummary {
	id: string | undefined;
	/** Unix seconds. */
	date: number;
	status: string | null;
	isUnpaid: boolean;
	amountPaid: number;
	amountDue: number;
	/** Cents; negative for a credit invoice. Absent from an API older than the client. */
	total?: number;
	currency: string;
	hostedInvoiceUrl: string | null | undefined;
	purchase: { kind: "credits" } | null;
	/** The plan's name. */
	description?: string | null;
}
