import { describe, expect, it } from "bun:test";
import { I18nProvider } from "@lingui/react";
import { i18n, initI18n } from "@superset/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { cardArgs, tinyUsageCardArgs } from "../../fixtures";
import { AllowanceCard } from "./AllowanceCard";

initI18n("en");

const unlimitedCard = (usd: number) =>
	renderToStaticMarkup(
		<I18nProvider i18n={i18n}>
			<AllowanceCard
				{...cardArgs("unlimited")}
				metered={{ gbHours: usd / 0.06, usd }}
				billing={null}
			/>
		</I18nProvider>,
	);

describe("AllowanceCard", () => {
	it("shows usage under a cent as <$0.01, not $0.00", () => {
		const html = renderToStaticMarkup(
			<I18nProvider i18n={i18n}>
				<AllowanceCard {...tinyUsageCardArgs()} billing={null} />
			</I18nProvider>,
		);
		expect(html).toContain("&lt;$0.01 used");
		expect(html).not.toContain("$0.00");
	});

	it("shows whole dollars when the card has no allowance", () => {
		expect(unlimitedCard(63.17)).toContain("$63 used");
	});

	it("keeps cents under a dollar when the card has no allowance", () => {
		expect(unlimitedCard(0.4)).toContain("$0.40 used");
		expect(unlimitedCard(0.004)).toContain("&lt;$0.01 used");
	});
});
