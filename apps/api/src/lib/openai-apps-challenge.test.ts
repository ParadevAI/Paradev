import { expect, test } from "bun:test";
import { GET } from "../app/.well-known/openai-apps-challenge/route";

const path = "/.well-known/openai-apps-challenge";

test("OpenAI receives only the plain-text challenge on the MCP origin", async () => {
	const response = GET(
		new Request(`http://internal.test${path}`, {
			headers: {
				"x-forwarded-host": "api.paradev.com",
				"x-forwarded-proto": "https",
			},
		}),
	);

	expect(response.status).toBe(200);
	expect(response.headers.get("content-type")).toBe(
		"text/plain; charset=utf-8",
	);
	expect(response.headers.get("cache-control")).toBe("no-store");
	expect(await response.text()).toMatch(/^[\w-]{43}$/);
});

test("other API hosts do not serve the OpenAI challenge", () => {
	const response = GET(new Request(`https://api.superset.sh${path}`));
	expect(response.status).toBe(404);
});
