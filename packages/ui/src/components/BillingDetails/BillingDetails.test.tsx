import { describe, expect, it } from "bun:test";
import { I18nProvider } from "@lingui/react";
import { i18n, initI18n } from "@superset/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { BillingDetails } from "./BillingDetails";
import { BILLING_DETAILS, BILLING_DETAILS_EMPTY, withCard } from "./fixtures";
import type { BillingDetailsData } from "./types";

initI18n("en");

const render = (details: BillingDetailsData) =>
	renderToStaticMarkup(
		<I18nProvider i18n={i18n}>
			<BillingDetails
				details={details}
				onEdit={() => undefined}
				isOpeningPortal={false}
				linkIconSrc="/stripe-link.png"
				cardBrandIconSrcs={{ visa: "/card-brands/visa.svg" }}
			/>
		</I18nProvider>,
	);

describe("BillingDetails", () => {
	it("puts the brand logo before a card label", () => {
		const html = render(BILLING_DETAILS);
		expect(html).toContain('src="/card-brands/visa.svg"');
		expect(html).not.toContain("lucide-credit-card");
		expect(html.indexOf("/card-brands/visa.svg")).toBeLessThan(
			html.indexOf("Visa ending in 4242"),
		);
	});

	it("keeps the generic card icon for a brand without a logo", () => {
		const html = render(withCard("eftpos_au", "1234"));
		expect(html).toContain("lucide-credit-card");
		expect(html).not.toContain("card-brands");
	});

	it("offers Add tax ID only without one on file", () => {
		expect(render(BILLING_DETAILS)).not.toContain("Add tax ID");
		expect(render(BILLING_DETAILS_EMPTY)).toContain("Add tax ID");
	});

	it("shows the Link logo for Link", () => {
		const html = render({
			...BILLING_DETAILS,
			paymentMethod: { type: "link", brand: "Link", last4: null },
		});
		expect(html).toContain('src="/stripe-link.png"');
		expect(html).toContain("Link by Stripe");
	});
});
