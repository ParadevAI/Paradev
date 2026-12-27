import { describe, expect, test } from "bun:test";
import { CLIError } from "@superset/cli-framework";
import { parseStorageValue, storageScope, userJwt } from "./storageTools";

function recordingFetch(status: number, body: unknown) {
	const requests: { url: string; headers: Headers }[] = [];
	const fetchImpl = (async (url: string, init?: RequestInit) => {
		requests.push({ url, headers: new Headers(init?.headers) });
		return Response.json(body, { status });
	}) as unknown as typeof fetch;
	return { fetchImpl, requests };
}

describe("userJwt", () => {
	test("passes an OAuth access token through", async () => {
		const { fetchImpl, requests } = recordingFetch(200, {});
		expect(await userJwt("a.b.c", fetchImpl)).toBe("a.b.c");
		expect(requests).toHaveLength(0);
	});

	test("exchanges an API key for a token", async () => {
		const { fetchImpl, requests } = recordingFetch(200, { token: "minted" });
		expect(await userJwt("sk_live_abc", fetchImpl)).toBe("minted");
		expect(requests[0]?.url).toEndWith("/api/auth/token");
		expect(requests[0]?.headers.get("x-api-key")).toBe("sk_live_abc");
	});
});

describe("storage flags", () => {
	test("an unknown scope is refused", () => {
		expect(() => storageScope("public")).toThrow('Unknown scope "public"');
		expect(storageScope(undefined)).toBe("slot");
	});

	test("a value must be JSON", () => {
		expect(parseStorageValue('{"n":1}', "--value")).toEqual({ n: 1 });
		expect(() => parseStorageValue("text", "--value")).toThrow(CLIError);
	});
});
