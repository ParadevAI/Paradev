/// <reference types="bun" />
import { afterEach, expect, test } from "bun:test";
import intake from "./index";

const ENV = {
	AXIOM_OTLP_URL: "https://axiom.test",
	AXIOM_LOGS_DATASET: "hosts",
	AXIOM_INGEST_TOKEN: "ingest-token",
	SAZABI_OTLP_URL: "https://sazabi.test/key",
};
const BATCH = JSON.stringify({ resourceLogs: [] });
const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
});

function serve(axiomStatus: number) {
	const sent: Array<{ url: string; headers: Headers; body: string }> = [];
	globalThis.fetch = (async (input: string | URL, init?: RequestInit) => {
		const url = String(input);
		sent.push({
			url,
			headers: new Headers(init?.headers as Record<string, string>),
			body: String(init?.body),
		});
		return new Response(null, {
			status: url.startsWith(ENV.AXIOM_OTLP_URL) ? axiomStatus : 200,
		});
	}) as typeof fetch;
	return sent;
}

async function post(body: string, path = "/v1/logs") {
	const pending: Promise<unknown>[] = [];
	const response = await intake.fetch(
		new Request(`https://logs.test${path}`, { method: "POST", body }) as never,
		ENV,
		{ waitUntil: (work: Promise<unknown>) => pending.push(work) } as never,
	);
	await Promise.all(pending);
	return response;
}

test("a batch reaches Axiom with the token and Sazabi without it", async () => {
	const sent = serve(200);

	expect((await post(BATCH)).status).toBe(200);
	const axiom = sent.find((call) => call.url === "https://axiom.test/v1/logs");
	const sazabi = sent.find(
		(call) => call.url === "https://sazabi.test/key/v1/logs",
	);
	expect(axiom?.headers.get("authorization")).toBe("Bearer ingest-token");
	expect(axiom?.headers.get("x-axiom-dataset")).toBe("hosts");
	expect(axiom?.body).toBe(BATCH);
	expect(sazabi?.headers.get("authorization")).toBeNull();
	expect(sazabi?.body).toBe(BATCH);
});

test("a body that is not OTLP logs is refused and forwarded nowhere", async () => {
	const sent = serve(200);

	expect((await post("{}")).status).toBe(400);
	expect((await post("not json")).status).toBe(400);
	expect((await post(BATCH, "/v1/traces")).status).toBe(404);
	expect(sent).toHaveLength(0);
});

test("an oversized body is refused", async () => {
	const sent = serve(200);

	expect((await post(" ".repeat(1_000_001) + BATCH)).status).toBe(413);
	expect(sent).toHaveLength(0);
});

test("Axiom's failure is a retryable answer for the sender", async () => {
	serve(503);
	expect((await post(BATCH)).status).toBe(502);
	serve(429);
	expect((await post(BATCH)).status).toBe(429);
	serve(401);
	expect((await post(BATCH)).status).toBe(502);
});
