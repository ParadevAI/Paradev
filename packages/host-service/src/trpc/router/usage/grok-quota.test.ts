import { describe, expect, it } from "bun:test";
import { classifyGrokToken, parseGrokQuotaPayload } from "./grok-quota";

function varint(value: number): number[] {
	const bytes: number[] = [];
	let remaining = value;
	do {
		let byte = remaining & 0x7f;
		remaining = Math.floor(remaining / 128);
		if (remaining > 0) byte |= 0x80;
		bytes.push(byte);
	} while (remaining > 0);
	return bytes;
}

function message(field: number, payload: number[]): number[] {
	return [...varint((field << 3) | 2), ...varint(payload.length), ...payload];
}

describe("parseGrokQuotaPayload", () => {
	it("reads the weekly percent and reset from a gRPC-web frame", () => {
		const percent = new Uint8Array(4);
		new DataView(percent.buffer).setFloat32(0, 42.5, true);
		const reset = 1_800_000_000;
		const payload = message(1, [
			(1 << 3) | 5,
			...percent,
			...message(5, [...varint(1 << 3), ...varint(reset)]),
		]);
		const framed = new Uint8Array([0, 0, 0, 0, payload.length, ...payload]);
		expect(
			parseGrokQuotaPayload(framed, new Date("2026-01-01T00:00:00Z")),
		).toEqual({
			usedPercent: 42.5,
			resetsAt: new Date(reset * 1000),
		});
	});
});

describe("classifyGrokToken", () => {
	const now = Date.parse("2026-11-21T06:00:00Z");
	const lapsed = "2026-11-21T05:58:15.806403Z";

	it("is live before the access token lapses", () => {
		expect(classifyGrokToken({ expires_at: "2026-11-21T06:30:00Z" }, now)).toBe(
			"live",
		);
	});

	it("is stale when the access token lapsed and a refresh token remains", () => {
		expect(
			classifyGrokToken({ expires_at: lapsed, refresh_token: "r" }, now),
		).toBe("token_stale");
	});

	it("is expired when the access token lapsed with no refresh token", () => {
		expect(classifyGrokToken({ expires_at: lapsed }, now)).toBe(
			"token_expired",
		);
		expect(
			classifyGrokToken({ expires_at: lapsed, refresh_token: "" }, now),
		).toBe("token_expired");
	});
});
