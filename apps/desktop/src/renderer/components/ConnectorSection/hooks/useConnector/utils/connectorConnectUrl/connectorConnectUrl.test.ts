import { expect, test } from "bun:test";
import { connectorConnectUrl } from "./connectorConnectUrl";

const returnsTo = (marketplace: string) =>
	new URL(
		connectorConnectUrl({
			apiUrl: "https://api.test",
			slug: "linear",
			organizationId: "org-1",
			method: "oauth2",
			plugin: { name: "linear", marketplace },
		}),
	).searchParams.get("plugin");

test("only a Paradev plugin asks to return to its page, which the browser finds by name alone", () => {
	expect(returnsTo("superset")).toBe("linear");
	expect(returnsTo("organization-org-1")).toBeNull();
});
