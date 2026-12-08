import { describe, expect, test } from "bun:test";
import { extractSetupToken } from "./extractSetupToken";

const BODY = "Ab3_dE-f".repeat(12);
const TOKEN = `sk-ant-oat01-${BODY}`;

describe("extractSetupToken", () => {
	test("reads the token from coloured output", () => {
		const output = `\x1b[32m✓ Long-lived token created\x1b[0m\r\n\r\n\x1b[1m${TOKEN}\x1b[0m\r\n\r\nStore this token securely.`;
		expect(extractSetupToken(output)).toBe(TOKEN);
	});

	test("joins a token the CLI wrapped across lines", () => {
		const output = `Your token:\r\n\r\n${TOKEN.slice(0, 50)}\r\n${TOKEN.slice(50)}\r\n\r\nStore this token securely.`;
		expect(extractSetupToken(output)).toBe(TOKEN);
	});

	test("ignores output without a complete token", () => {
		expect(extractSetupToken("Opening browser…")).toBeNull();
		expect(extractSetupToken("sk-ant-oat01-short")).toBeNull();
	});
});
