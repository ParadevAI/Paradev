import { describe, expect, it } from "bun:test";
import { I18nProvider } from "@lingui/react";
import { i18n, initI18n } from "@superset/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { CloudUsagePage } from "./CloudUsagePage";
import { STORY_TODAY, StoryLink, unpricedArgs } from "./fixtures";

initI18n("en");

describe("CloudUsagePage with no rate", () => {
	it("fails its load", () => {
		const html = renderToStaticMarkup(
			<I18nProvider i18n={i18n}>
				<CloudUsagePage
					Link={StoryLink}
					navigate={() => undefined}
					isAdmin
					today={STORY_TODAY}
					{...unpricedArgs()}
				/>
			</I18nProvider>,
		);
		expect(html).toContain("Failed to load usage");
	});
});
