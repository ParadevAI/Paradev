import { expect, mock, test } from "bun:test";

mock.module("server-only", () => ({}));
const { GET } = await import("./route");

test("the home page Markdown is not reusable by a downstream cache", async () => {
	const response = await GET();
	expect(response.headers.get("content-type")).toBe(
		"text/markdown; charset=utf-8",
	);
	expect(response.headers.get("x-robots-tag")).toBe("noindex");
	expect(response.headers.get("cache-control")).toBe(
		"public, max-age=0, must-revalidate",
	);
});
