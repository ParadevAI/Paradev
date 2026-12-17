/// <reference types="bun" />
import { afterEach, expect, test } from "bun:test";
import { BODY_BUDGET_BYTES, bytesToDrop } from "./budget";
import ingress from "./index";

const ENV = { ROUTER_ORIGIN: "https://router.test" };
const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
});

function capture() {
	const sent: Array<{ url: string; headers: Headers; body: string }> = [];
	globalThis.fetch = (async (input: Request) => {
		sent.push({
			url: input.url,
			headers: input.headers,
			body: await input.text(),
		});
		return new Response("ok");
	}) as typeof fetch;
	return sent;
}

test("passes a body under the budget to the router unchanged", async () => {
	const sent = capture();
	const body = JSON.stringify({
		input: [{ image_url: "data:image/png;base64,AAAA" }],
	});

	await ingress.fetch(
		new Request("https://router.superset.sh/codex/responses?x=1", {
			method: "POST",
			headers: {
				authorization: "Bearer t",
				"content-type": "application/json",
			},
			body,
		}),
		ENV,
	);

	expect(sent[0]?.url).toBe("https://router.test/codex/responses?x=1");
	expect(sent[0]?.headers.get("authorization")).toBe("Bearer t");
	expect(sent[0]?.body).toBe(body);
});

test("sends an oversized body within the budget", async () => {
	const sent = capture();
	const shot = `data:image/png;base64,${"A".repeat(5_000_000)}`;
	const body = JSON.stringify({
		input: [shot, shot, shot, shot].map((url) => ({
			type: "input_image",
			image_url: url,
		})),
	});

	await ingress.fetch(
		new Request("https://router.superset.sh/codex/responses", {
			method: "POST",
			headers: {
				authorization: "Bearer t",
				"content-length": String(body.length),
			},
			body,
		}),
		ENV,
	);

	expect(sent[0]?.headers.get("authorization")).toBe("Bearer t");
	expect(sent[0]?.body.length).toBeLessThanOrEqual(BODY_BUDGET_BYTES);
	expect(sent[0]?.body.endsWith(`"image_url":"${shot}"}]}`)).toBe(true);
	expect(sent[0]?.body.split(shot)).toHaveLength(3);
});

test("drops in fixed steps, so a growing thread keeps the same images dropped", () => {
	expect(bytesToDrop(BODY_BUDGET_BYTES + 1)).toBe(
		bytesToDrop(BODY_BUDGET_BYTES + 7_000_000),
	);
	expect(bytesToDrop(BODY_BUDGET_BYTES + 9_000_000)).toBeGreaterThan(
		bytesToDrop(BODY_BUDGET_BYTES + 7_000_000),
	);
});
