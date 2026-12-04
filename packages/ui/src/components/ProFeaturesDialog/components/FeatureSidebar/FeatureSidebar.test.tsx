import { describe, expect, it } from "bun:test";
import { I18nProvider } from "@lingui/react";
import { i18n, initI18n } from "@superset/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { Dialog } from "../../../ui/dialog";
import { FeatureSidebar } from "./FeatureSidebar";

initI18n("en");

function render(highlightedFeatureId: string) {
	return renderToStaticMarkup(
		<I18nProvider i18n={i18n}>
			<Dialog open>
				<FeatureSidebar
					highlightedFeatureId={highlightedFeatureId}
					onSelectFeature={() => {}}
					selectedFeatureId={highlightedFeatureId}
				/>
			</Dialog>
		</I18nProvider>,
	);
}

describe("FeatureSidebar", () => {
	it("opened for cloud workspaces, it is the Team list with cloud first", () => {
		const html = render("cloud-workspaces");
		expect(html).toContain("Team Features");
		expect(html.indexOf("Cloud Workspaces")).toBeLessThan(
			html.indexOf("Remote Access"),
		);
	});

	it("opened for a Pro feature, it is the Pro list with cloud last", () => {
		const html = render("remote-access");
		expect(html).toContain("Pro Features");
		expect(html.lastIndexOf("Cloud Workspaces")).toBeGreaterThan(
			html.lastIndexOf("Remote Access"),
		);
	});
});
