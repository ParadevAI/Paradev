import { describe, expect, test } from "bun:test";
import { hostBearer } from "./host-bearer";

const relay = "https://relay.example.com";
const relayUrl = () => relay;

describe("hostBearer", () => {
	test("sends the user's JWT only to a host behind the relay", () => {
		const base = { relayUrl, sandboxToken: null, jwt: "jwt" };
		expect(hostBearer(`${relay}/hosts/org.machine`, base)).toBe("jwt");
		expect(hostBearer("https://evil.example.com/hosts/x", base)).toBeNull();
		expect(
			hostBearer("https://relay.example.com.evil.example/hosts/x", base),
		).toBeNull();
		expect(hostBearer(relay, base)).toBeNull();
	});

	test("prefers the sandbox token the cloud signed for that host", () => {
		expect(
			hostBearer("https://sandbox.example.com", {
				relayUrl: () => {
					throw new Error("relay not needed");
				},
				sandboxToken: "sandbox",
				jwt: "jwt",
			}),
		).toBe("sandbox");
	});
});
