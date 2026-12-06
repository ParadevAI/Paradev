import { describe, expect, it } from "bun:test";
import { I18nProvider } from "@lingui/react";
import { i18n, initI18n } from "@superset/i18n";
import { renderToStaticMarkup } from "react-dom/server";
import { CloudUsagePage } from "./CloudUsagePage";
import { STORY_TODAY, StoryLink, unpricedArgs } from "./fixtures";
import { workspaceOf } from "./utils/workspaceOf";

initI18n("en");

const html = (unlimited: boolean) =>
	renderToStaticMarkup(
		<I18nProvider i18n={i18n}>
			<CloudUsagePage
				Link={StoryLink}
				navigate={() => undefined}
				isAdmin
				today={STORY_TODAY}
				{...unpricedArgs(unlimited)}
			/>
		</I18nProvider>,
	);

describe("CloudUsagePage with no rate", () => {
	it("shows only an unlimited plan's usage, in GB-hours, and fails any other plan's load", () => {
		const unlimited = html(true);
		expect(unlimited).toContain("GB-hours used");
		expect(unlimited).not.toContain("in this period");
		expect(unlimited).not.toContain("$");
		expect(unlimited).not.toContain("Failed to load usage");
		expect(unlimited).not.toContain("—");
		const [row] = unpricedArgs(true).workspaces.data?.items ?? [];
		const name = row && workspaceOf(row)?.name;
		const cells = unlimited.split("<tr").find((tr) => tr.includes(`>${name}<`));
		expect(cells).toContain(`>${row?.gbHours.toFixed(0)} GB-hours<`);
		expect(html(false)).toContain("Failed to load usage");
	});
});
