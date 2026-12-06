import amexIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/amex.svg";
import dinersIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/diners.svg";
import discoverIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/discover.svg";
import jcbIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/jcb.svg";
import mastercardIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/mastercard.svg";
import unionpayIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/unionpay.svg";
import visaIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/visa.svg";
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
	visa: visaIcon,
	mastercard: mastercardIcon,
	amex: amexIcon,
	discover: discoverIcon,
	diners: dinersIcon,
	jcb: jcbIcon,
	unionpay: unionpayIcon,
};
