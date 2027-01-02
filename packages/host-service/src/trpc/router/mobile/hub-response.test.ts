import { describe, expect, test } from "bun:test";
import { hubResponseError } from "./hub-response";

describe("hubResponseError", () => {
	test("a device the hub could not boot is not a server error", () => {
		const error = hubResponseError(200, {
			ok: false,
			error: "Failed to boot iOS simulator iPhone",
		});
		expect(error?.code).toBe("PRECONDITION_FAILED");
		expect(error?.message).toBe("Failed to boot iOS simulator iPhone");
	});

	test("a request the hub rejects or throws on stays a server error", () => {
		for (const status of [400, 401, 405, 500]) {
			expect(
				hubResponseError(status, { ok: false, error: "Unauthorized" })?.code,
			).toBe("INTERNAL_SERVER_ERROR");
		}
		expect(hubResponseError(502, {})?.message).toBe("Device hub answered 502");
	});

	test("a successful answer is not an error", () => {
		expect(hubResponseError(200, { ok: true })).toBeNull();
		expect(hubResponseError(200, {})).toBeNull();
	});
});
