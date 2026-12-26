import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { validateAgentCredential } from "./validate";

let fetchSpy: ReturnType<typeof spyOn> | undefined;

function mockFetch(status: number) {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		new Response(null, { status }),
	);
	return fetchSpy;
}

afterEach(() => {
	fetchSpy?.mockRestore();
	fetchSpy = undefined;
});

describe("validateAgentCredential", () => {
	test("an OpenCode key is checked as a bearer against OpenCode Go's models", async () => {
		const spy = mockFetch(200);
		const result = await validateAgentCredential({
			agent: "opencode",
			kind: "api_key",
			value: "oc-go-key",
		});
		expect(result).toEqual({ ok: true });
		expect(String(spy.mock.calls[0]?.[0])).toBe(
			"https://opencode.ai/inference/go/openai/v1/models",
		);
		expect(spy.mock.calls[0]?.[1]?.headers).toEqual({
			Authorization: "Bearer oc-go-key",
		});
	});

	test("a refused OpenCode key is reported as rejected", async () => {
		mockFetch(401);
		const result = await validateAgentCredential({
			agent: "opencode",
			kind: "api_key",
			value: "oc-bad",
		});
		expect(result.ok).toBe(false);
		expect(result.i18nKey).toBe(
			"serverError.agentCredential.opencodeRejectedKey",
		);
	});
});
