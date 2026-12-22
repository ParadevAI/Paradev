import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { COMPANY } from "@superset/shared/constants";
import { FIRST_PARTY_MANIFESTS } from "@superset/shared/plugins";
import { renderToStaticMarkup } from "react-dom/server";
import { PluginRow } from "./PluginRow";

test("marketplace links match published plugin guides", () => {
	for (const manifest of Object.values(FIRST_PARTY_MANIFESTS)) {
		const { name, description, version } = manifest;
		const html = renderToStaticMarkup(
			<PluginRow
				name={name}
				displayName={manifest.extensions.superset.interface.displayName}
				description={description}
				version={version}
			/>,
		);
		const path = `/plugins/available/${name}`;
		const guide = new URL(
			`../../../../../../../../docs/content/docs${path}.mdx`,
			import.meta.url,
		);
		if (existsSync(guide)) {
			expect(html, name).toContain(`href="${COMPANY.DOCS_URL}${path}"`);
		} else {
			expect(html, name).not.toContain("/plugins/available/");
		}
	}
});
