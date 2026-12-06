/** `billing.details`, as the API returns it. */
export interface BillingDetailsData {
	name: string | null;
	email: string | null;
	address: {
		line1: string | null;
		line2: string | null;
		city: string | null;
		state: string | null;
		postalCode: string | null;
		country: string | null;
	} | null;
	paymentMethod: { type: string; brand: string; last4: string | null } | null;
	taxId: { type: string; value: string } | null;
}

export type BillingPortalFlow = "payment_method_update" | "general";

/** Stripe's `card.brand` value to that brand's logo URL. */
export type CardBrandIconSrcs = Partial<Record<string, string>>;
