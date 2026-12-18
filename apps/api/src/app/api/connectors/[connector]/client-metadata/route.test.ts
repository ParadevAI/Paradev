import { describe, expect, test } from "bun:test";
import { getConnector } from "@superset/shared/connectors";
import { GET } from "./route";

const POSTHOG_DOCUMENT_LIMIT_BYTES = 5 * 1024;
const ALWAYS_ALLOWED = ["openid", "profile", "email"];

describe("connector client metadata route", () => {
	test("the PostHog document declares each scope the connector requests", async () => {
		const response = await GET(
			new Request(
				"http://localhost/api/connectors/posthog_mcp/client-metadata",
			),
			{ params: Promise.resolve({ connector: "posthog_mcp" }) },
		);
		const body = await response.text();
		const document = JSON.parse(body);
		const declared = [
			...document["com.posthog"].scopes,
			...document["com.posthog"].optional_scopes,
		];
		const requested = getConnector("posthog_mcp")?.methods[0]?.scopes ?? [];

		expect(
			requested.filter(
				(scope) => !ALWAYS_ALLOWED.includes(scope) && !declared.includes(scope),
			),
		).toEqual([]);
		expect(document["com.posthog"].scopes).not.toEqual([]);
		expect(document.client_name).toBe("Paradev");
		expect(new TextEncoder().encode(body).length).toBeLessThanOrEqual(
			POSTHOG_DOCUMENT_LIMIT_BYTES,
		);
	});
});
