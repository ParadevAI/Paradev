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
		if (existsSync(`../docs/content/docs${path}.mdx`)) {
			expect(html).toContain(`href="${COMPANY.DOCS_URL}${path}"`);
		} else {
			expect(html).not.toContain("<a ");
		}
	}
});
