import { expect, test } from "bun:test";
import { decodeClaimsHeader, encodeClaimsHeader } from "./claimsHeader";

const claims = { userId: "user-1", name: "Zoë 山田 🚀", image: null };

test("a non-ASCII name survives the header as ASCII", () => {
	const header = encodeClaimsHeader(claims);
	expect(header).toMatch(/^[\x20-\x7e]+$/);
	expect(new Headers({ claims: header }).get("claims")).toBe(header);
	expect(decodeClaimsHeader(header)).toEqual(claims);
});

test("raw JSON from an older sender is still read", () => {
	expect(decodeClaimsHeader(JSON.stringify(claims))).toEqual(claims);
});

test("a header that is not JSON throws", () => {
	expect(() => decodeClaimsHeader("not-json")).toThrow();
	expect(() => decodeClaimsHeader("%E0%A4%A")).toThrow();
});
