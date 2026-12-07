import { describe, expect, test } from "bun:test";
import { getClientIp } from "./client-ip";

const headers = (values: Record<string, string>) => new Headers(values);

describe("getClientIp", () => {
	test("ignores cf-connecting-ip when the peer is not Cloudflare", () => {
		expect(
			getClientIp(
				headers({ "x-real-ip": "203.0.113.7", "cf-connecting-ip": "1.2.3.4" }),
			),
		).toBe("203.0.113.7");
	});

	test("uses cf-connecting-ip when the peer is a Cloudflare IPv4 edge", () => {
		expect(
			getClientIp(
				headers({
					"x-real-ip": "172.70.1.1",
					"cf-connecting-ip": "198.51.100.9",
				}),
			),
		).toBe("198.51.100.9");
	});

	test("uses cf-connecting-ip when the peer is a Cloudflare IPv6 edge", () => {
		expect(
			getClientIp(
				headers({
					"x-real-ip": "2a06:98c1::1",
					"cf-connecting-ip": "2001:db8::5",
				}),
			),
		).toBe("2001:db8::5");
	});

	test("keeps the Cloudflare peer when cf-connecting-ip is not an address", () => {
		expect(
			getClientIp(
				headers({ "x-real-ip": "104.16.0.1", "cf-connecting-ip": "spoofed" }),
			),
		).toBe("104.16.0.1");
	});

	test("falls back to the first forwarded address", () => {
		expect(
			getClientIp(headers({ "x-forwarded-for": "192.0.2.4, 10.0.0.1" })),
		).toBe("192.0.2.4");
	});

	test("returns null without any address header", () => {
		expect(getClientIp(headers({ "cf-connecting-ip": "1.2.3.4" }))).toBeNull();
	});
});
