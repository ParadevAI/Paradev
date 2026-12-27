import { describe, expect, test } from "bun:test";
import { inlineMessages } from "./inlineMessages";

describe("inlineMessages", () => {
	test("sends no catalog for English, which the client bundle already has", () => {
		expect(
			inlineMessages({ locale: "en", messages: { a: "Sign in" } }),
		).toBeUndefined();
	});

	test("sends the catalog for other locales", () => {
		const messages = { a: "サインイン" };
		expect(inlineMessages({ locale: "ja", messages })).toBe(messages);
	});
});
