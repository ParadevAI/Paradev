/// <reference types="bun" />
import { afterEach, expect, setSystemTime, spyOn, test } from "bun:test";
import {
	logIntakeApiKey,
	sandboxHostSecret,
} from "@superset/shared/sandbox/gate";
import intake from "./index";

const SECRET = "a-shared-secret-that-is-at-least-thirty-two-bytes";
let allowed = true;
const ENV = {
	AXIOM_OTLP_URL: "https://axiom.test",
	AXIOM_LOGS_DATASET: "hosts",
	AXIOM_INGEST_TOKEN: "ingest-token",
	SAZABI_OTLP_URL: "https://sazabi.test/key",
	SANDBOX_GATE_SECRET: SECRET,
	WORKSPACE_LIMIT: { limit: async () => ({ success: allowed }) },
};
const BATCH = JSON.stringify({
	resourceLogs: [
		{
			resource: {
				attributes: [
					{ key: "cloud_workspace.id", value: { stringValue: "ws-other" } },
					{ key: "service.name", value: { stringValue: "host-service" } },
				],
			},
		},
	],
});
const realFetch = globalThis.fetch;

afterEach(() => {
	globalThis.fetch = realFetch;
	allowed = true;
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

const credential = async (workspaceId = "ws-1") =>
	`${workspaceId}.${await sandboxHostSecret(SECRET, workspaceId)}`;

async function post(
	body: string,
	{
		path = "/v1/logs",
		as,
		bearer,
	}: { path?: string; as?: string | null; bearer?: string } = {},
) {
	const sender = as === undefined ? await credential() : as;
	const pending: Promise<unknown>[] = [];
	const response = await intake.fetch(
		new Request(`https://logs.test${path}`, {
			method: "POST",
			body,
			headers: bearer
				? { authorization: `Bearer ${bearer}` }
				: sender
					? { "x-superset-sandbox-credential": sender }
					: {},
		}) as never,
		ENV as never,
		{ waitUntil: (work: Promise<unknown>) => pending.push(work) } as never,
	);
	await Promise.all(pending);
	return response;
}

const workspaceIds = (body: string | undefined) =>
	JSON.parse(body ?? "{}").resourceLogs[0].resource.attributes.filter(
		(attribute: { key: string }) => attribute.key === "cloud_workspace.id",
	);

const FORGED = JSON.stringify({
	resourceLogs: [
		{
			resource: {
				attributes: [
					{ key: "environment.id", value: { stringValue: "victim-env" } },
					{ key: "cloud_workspace.id", value: { stringValue: "ws-victim" } },
				],
			},
			scopeLogs: [
				{
					scope: {
						attributes: [
							{ key: "boot.id", value: { stringValue: "victim-boot" } },
							{ key: "organization.id", value: { stringValue: "victim-org" } },
						],
					},
					logRecords: [
						{
							attributes: [
								{
									key: "cloud_workspace.id",
									value: { stringValue: "ws-victim" },
								},
								{ key: "event", value: { stringValue: "kept" } },
							],
						},
					],
				},
			],
		},
	],
});

test("a box's batch reaches Axiom with the token and Sazabi without it", async () => {
	const sent = serve(200);

	expect((await post(BATCH)).status).toBe(200);
	const axiom = sent.find((call) => call.url === "https://axiom.test/v1/logs");
	const sazabi = sent.find(
		(call) => call.url === "https://sazabi.test/key/v1/logs",
	);
	expect(axiom?.headers.get("authorization")).toBe("Bearer ingest-token");
	expect(axiom?.headers.get("x-axiom-dataset")).toBe("hosts");
	expect(sazabi?.headers.get("authorization")).toBeNull();
	expect(sazabi?.body).toBe(axiom?.body ?? "");
});

test("the workspace on a line is the credential's, not the body's", async () => {
	const sent = serve(200);

	await post(BATCH);
	expect(workspaceIds(sent[0]?.body)).toEqual([
		{ key: "cloud_workspace.id", value: { stringValue: "ws-1" } },
	]);
});

test("a box cannot name another tenant at any level of its batch", async () => {
	const sent = serve(200);

	await post(FORGED);
	const forwarded = sent[0]?.body ?? "";
	expect(forwarded).not.toContain("victim");
	expect(forwarded).toContain("kept");
	expect(workspaceIds(forwarded)).toEqual([
		{ key: "cloud_workspace.id", value: { stringValue: "ws-1" } },
	]);
});

test("the API's own lines pass as written, and only with its key", async () => {
	const sent = serve(200);
	allowed = false;

	expect((await post(BATCH, { bearer: "not-the-key" })).status).toBe(401);
	expect(sent).toHaveLength(0);
	const key = await logIntakeApiKey(SECRET);
	expect((await post(BATCH, { bearer: key })).status).toBe(200);
	expect(sent[0]?.body).toBe(BATCH);
});

test("a sender without a box's credential is refused and forwarded nowhere", async () => {
	const sent = serve(200);
	const other = (await credential("ws-2")).split(".")[1];

	expect((await post(BATCH, { as: null })).status).toBe(401);
	expect((await post(BATCH, { as: "ws-1.wrong" })).status).toBe(401);
	expect((await post(BATCH, { as: `ws-1.${other}` })).status).toBe(401);
	expect(sent).toHaveLength(0);
});

test("a workspace over its rate is refused", async () => {
	const sent = serve(200);
	allowed = false;

	expect((await post(BATCH)).status).toBe(429);
	expect(sent).toHaveLength(0);
});

test("a body that is not OTLP logs, or is too large, is refused", async () => {
	const sent = serve(200);

	expect((await post("{}")).status).toBe(400);
	expect((await post("not json")).status).toBe(400);
	expect((await post(BATCH, { path: "/v1/traces" })).status).toBe(404);
	expect((await post(" ".repeat(256_001) + BATCH)).status).toBe(413);
	expect((await post("é".repeat(128_001))).status).toBe(413);
	expect(sent).toHaveLength(0);
});

test("Axiom's failure is a retryable answer for the box", async () => {
	const sent = serve(503);
	expect((await post(BATCH)).status).toBe(502);
	expect(sent.some((call) => call.url.startsWith(ENV.SAZABI_OTLP_URL))).toBe(
		false,
	);
	serve(429);
	expect((await post(BATCH)).status).toBe(429);
	serve(401);
	expect((await post(BATCH)).status).toBe(502);
});

const resourceOf = (body: string | undefined) =>
	Object.fromEntries(
		JSON.parse(body ?? "{}").resourceLogs[0].resource.attributes.map(
			(attribute: { key: string; value: { stringValue: string } }) => [
				attribute.key,
				attribute.value.stringValue,
			],
		),
	);

const boxBatch = (attributes: Record<string, string>) =>
	JSON.stringify({
		resourceLogs: [
			{
				resource: {
					attributes: Object.entries(attributes).map(([key, value]) => ({
						key,
						value: { stringValue: value },
					})),
				},
			},
		],
	});

test("the organization and boot are the box's own resource values, when they have the shape of an id", async () => {
	const sent = serve(200);

	await post(
		boxBatch({
			"organization.id": "0b6c1f0e-2d8a-4f7e-93b5-c0d1a2e3f4b5",
			"boot.id": "boot_01",
			"service.name": "host-service",
		}),
	);
	expect(resourceOf(sent[0]?.body)).toEqual({
		"organization.id": "0b6c1f0e-2d8a-4f7e-93b5-c0d1a2e3f4b5",
		"boot.id": "boot_01",
		"service.name": "host-service",
		"cloud_workspace.id": "ws-1",
	});

	await post(boxBatch({ "organization.id": "a b", "boot.id": "x".repeat(65) }));
	expect(resourceOf(sent[2]?.body)).toEqual({ "cloud_workspace.id": "ws-1" });
});

test("each refusal is one warn line with its reason and the workspace, at most once a minute", async () => {
	serve(200);
	const lines: unknown[] = [];
	const warn = spyOn(console, "warn").mockImplementation(
		(line: unknown) => void lines.push(line),
	);
	setSystemTime(Date.now() + 10 * 60_000);
	try {
		await post(BATCH, { as: null });
		await post(BATCH, { as: "ws-refused.wrong" });
		await post("{}", { as: await credential("ws-refused") });
		await post("{}", { as: await credential("ws-refused") });
		allowed = false;
		await post(BATCH, { as: await credential("ws-refused") });
	} finally {
		setSystemTime();
		warn.mockRestore();
	}
	expect(lines).toEqual([
		expect.objectContaining({
			event: "log_intake.refused",
			status: 401,
			reason: "no_credential",
		}),
		{
			event: "log_intake.refused",
			status: 401,
			reason: "bad_credential",
			workspaceId: "ws-refused",
		},
		{
			event: "log_intake.refused",
			status: 400,
			reason: "not_otlp_logs",
			workspaceId: "ws-refused",
		},
		{
			event: "log_intake.refused",
			status: 429,
			reason: "rate_limited",
			workspaceId: "ws-refused",
		},
	]);
});

test("a failed forward to Axiom is an error line with the workspace", async () => {
	serve(503);
	const lines: unknown[] = [];
	const error = spyOn(console, "error").mockImplementation(
		(line: unknown) => void lines.push(line),
	);
	try {
		await post(BATCH, { as: await credential("ws-axiom") });
	} finally {
		error.mockRestore();
	}
	expect(lines).toEqual([
		{ event: "log_intake.axiom_failed", workspaceId: "ws-axiom", status: 503 },
	]);
});
