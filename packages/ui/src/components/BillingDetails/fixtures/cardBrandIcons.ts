import amexIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/amex.svg";
import dinersIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/diners.svg";
import discoverIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/discover.svg";
import jcbIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/jcb.svg";
import mastercardIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/mastercard.svg";
import unionpayIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/unionpay.svg";
import visaIcon from "../../../../../../apps/desktop/src/renderer/assets/card-brands/visa.svg";
import type { CardBrandIconSrcs } from "../types";

/** Desktop's copies, so stories show the logos the app ships. */
export const CARD_BRAND_ICONS: CardBrandIconSrcs = {
	visa: visaIcon,
	mastercard: mastercardIcon,
	amex: amexIcon,
	discover: discoverIcon,
	diners: dinersIcon,
	jcb: jcbIcon,
	unionpay: unionpayIcon,
};
