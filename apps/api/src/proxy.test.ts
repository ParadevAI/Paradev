import { describe, expect, test } from "bun:test";
import { NextRequest } from "next/server";
import proxy from "./proxy";

function preflight(origin: string) {
	return proxy(
		new NextRequest("https://api.test/api/trpc/user.me", {
			method: "OPTIONS",
			headers: { origin },
		}),
	).headers;
}

function allowedOrigin(origin: string) {
	return preflight(origin).get("Access-Control-Allow-Origin");
}

describe("API CORS", () => {
	test("admits the configured web origin and its twin on the other root domain", () => {
		expect(allowedOrigin("https://app.superset.sh")).toBe(
			"https://app.superset.sh",
		);
		expect(allowedOrigin("https://app.paradev.com")).toBe(
			"https://app.paradev.com",
		);
	});

	test("refuses a lookalike origin", () => {
		expect(allowedOrigin("https://app.paradev.com.evil.example")).toBe("");
	});

	test("lets the web origin send credentials", () => {
		expect(
			preflight("https://app.superset.sh").get(
				"Access-Control-Allow-Credentials",
			),
		).toBe("true");
	});

	test("admits the marketing origin without credentials", () => {
		const headers = preflight("https://marketing.test");
		expect(headers.get("Access-Control-Allow-Origin")).toBe(
			"https://marketing.test",
		);
		expect(headers.get("Access-Control-Allow-Credentials")).toBeNull();
	});
});
