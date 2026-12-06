import type { BillingDetailsData, CardBrandIconSrcs } from "../types";

export const BILLING_DETAILS: BillingDetailsData = {
	name: "Northwind Labs",
	email: "billing@example.com",
	address: {
		line1: "100 Example Street",
		line2: "Suite 4",
		city: "Springfield",
		state: "CA",
		postalCode: "94000",
		country: "US",
	},
	paymentMethod: { type: "card", brand: "visa", last4: "4242" },
	taxId: { type: "us_ein", value: "12-3456789" },
};

export const BILLING_DETAILS_EMPTY: BillingDetailsData = {
	name: null,
	email: null,
	address: null,
	paymentMethod: null,
	taxId: null,
};

export const withCard = (brand: string, last4: string): BillingDetailsData => ({
	...BILLING_DETAILS,
	paymentMethod: { type: "card", brand, last4 },
});

export const CARD_BRAND_ICONS: CardBrandIconSrcs = {
	visa: "/card-brands/visa.svg",
	mastercard: "/card-brands/mastercard.svg",
	amex: "/card-brands/amex.svg",
	discover: "/card-brands/discover.svg",
	diners: "/card-brands/diners.svg",
	jcb: "/card-brands/jcb.svg",
	unionpay: "/card-brands/unionpay.svg",
};
