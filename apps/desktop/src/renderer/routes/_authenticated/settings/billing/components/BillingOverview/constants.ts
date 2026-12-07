import type { CardBrandIconSrcs } from "@superset/ui/billing-details";
import amexIcon from "renderer/assets/card-brands/amex.svg";
import dinersIcon from "renderer/assets/card-brands/diners.svg";
import discoverIcon from "renderer/assets/card-brands/discover.svg";
import jcbIcon from "renderer/assets/card-brands/jcb.svg";
import mastercardIcon from "renderer/assets/card-brands/mastercard.svg";
import unionpayIcon from "renderer/assets/card-brands/unionpay.svg";
import visaIcon from "renderer/assets/card-brands/visa.svg";

export const CARD_BRAND_ICONS: CardBrandIconSrcs = {
	visa: visaIcon,
	mastercard: mastercardIcon,
	amex: amexIcon,
	discover: discoverIcon,
	diners: dinersIcon,
	jcb: jcbIcon,
	unionpay: unionpayIcon,
};
