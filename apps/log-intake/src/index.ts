import { SANDBOX_TELEMETRY_KEYS } from "@superset/shared/sandbox/contract";
import {
	logIntakeApiKey,
	SANDBOX_API_CREDENTIAL_HEADER,
	sandboxHostSecret,
} from "@superset/shared/sandbox/gate";
import { assertEnv, type LogIntakeEnv } from "./env";

const MAX_BODY_BYTES = 256_000;
const FORWARD_TIMEOUT_MS = 10_000;

interface OtlpAttribute {
	key: string;
	value: unknown;
}

interface Attributed {
	attributes?: OtlpAttribute[];
}

interface OtlpLogs {
	resourceLogs: Array<{
		resource?: Attributed;
		scopeLogs?: Array<{ scope?: Attributed; logRecords?: Attributed[] }>;
	}>;
}

const RESERVED_KEYS = new Set<string>(Object.values(SANDBOX_TELEMETRY_KEYS));

function logsUrl(origin: string): string {
	return new URL("v1/logs", origin.endsWith("/") ? origin : `${origin}/`).href;
}

function parseOtlpLogs(body: string): OtlpLogs | null {
	try {
		const parsed: unknown = JSON.parse(body);
		if (
			typeof parsed === "object" &&
			parsed !== null &&
			Array.isArray((parsed as OtlpLogs).resourceLogs)
		) {
			return parsed as OtlpLogs;
		}
	} catch {}
	return null;
}

function sameText(a: string, b: string): boolean {
	const left = new TextEncoder().encode(a);
	const right = new TextEncoder().encode(b);
	if (left.length !== right.length) return false;
	let difference = 0;
	for (let i = 0; i < left.length; i++) {
		difference |= (left[i] ?? 0) ^ (right[i] ?? 0);
	}
	return difference === 0;
}

/** The workspace a `<workspaceId>.<host secret>` credential proves, or null. */
async function workspaceOf(
	request: Request,
	gateSecret: string,
): Promise<string | null> {
	const credential = request.headers.get(SANDBOX_API_CREDENTIAL_HEADER);
	const dot = credential?.indexOf(".") ?? -1;
	if (!credential || dot <= 0) return null;
	const workspaceId = credential.slice(0, dot);
	const expected = await sandboxHostSecret(gateSecret, workspaceId);
	return sameText(credential.slice(dot + 1), expected) ? workspaceId : null;
}

async function fromApi(request: Request, gateSecret: string): Promise<boolean> {
	const bearer = request.headers.get("authorization");
	if (!bearer) return false;
	return sameText(bearer, `Bearer ${await logIntakeApiKey(gateSecret)}`);
}

function withoutReserved(holder: Attributed | undefined): Attributed {
	return {
		...holder,
		attributes: (holder?.attributes ?? []).filter(
			(attribute) => !RESERVED_KEYS.has(attribute.key),
		),
	};
}

/**
 * A box names its own workspace only through its credential, never the body:
 * every tenant key it wrote, at any level, is dropped before ours is added.
 */
function stampWorkspace(logs: OtlpLogs, workspaceId: string): string {
	for (const entry of logs.resourceLogs) {
		const resource = withoutReserved(entry.resource);
		resource.attributes?.push({
			key: SANDBOX_TELEMETRY_KEYS.cloudWorkspaceId,
			value: { stringValue: workspaceId },
		});
		entry.resource = resource;
		for (const scopeLog of entry.scopeLogs ?? []) {
			if (scopeLog.scope) scopeLog.scope = withoutReserved(scopeLog.scope);
			scopeLog.logRecords = scopeLog.logRecords?.map(withoutReserved);
		}
	}
	return JSON.stringify(logs);
}

/** The body as text, or null once it passes `limit` bytes, whatever the headers say. */
async function readCapped(
	request: Request,
	limit: number,
): Promise<string | null> {
	if (!request.body) return "";
	const reader = request.body.getReader();
	const chunks: Uint8Array[] = [];
	let size = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > limit) {
			await reader.cancel();
			return null;
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return new TextDecoder().decode(bytes);
}

async function send(
	url: string,
	body: string,
	headers: Record<string, string> = {},
): Promise<number> {
	const response = await fetch(url, {
		method: "POST",
		headers: { "content-type": "application/json", ...headers },
		body,
		signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
	});
	await response.body?.cancel();
	return response.status;
}

/**
 * OTLP/HTTP JSON logs from cloud boxes, which run customer code and so hold
 * no vendor credential, and from the API. Each batch goes to Axiom, then to
 * Sazabi; the sender hears Axiom's answer, so it retries on that alone.
 */
export default {
	async fetch(request, env, ctx): Promise<Response> {
		assertEnv(env);
		if (new URL(request.url).pathname !== "/v1/logs") {
			return new Response(null, { status: 404 });
		}
		if (request.method !== "POST") return new Response(null, { status: 405 });
		const trusted = await fromApi(request, env.SANDBOX_GATE_SECRET);
		const workspaceId = trusted
			? null
			: await workspaceOf(request, env.SANDBOX_GATE_SECRET);
		if (!trusted && !workspaceId) return new Response(null, { status: 401 });
		if (workspaceId) {
			const { success } = await env.WORKSPACE_LIMIT.limit({ key: workspaceId });
			if (!success) return new Response(null, { status: 429 });
		}
		if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
			return new Response(null, { status: 413 });
		}
		const received = await readCapped(request, MAX_BODY_BYTES);
		if (received === null) return new Response(null, { status: 413 });
		const logs = parseOtlpLogs(received);
		if (!logs) return new Response(null, { status: 400 });
		const body = workspaceId ? stampWorkspace(logs, workspaceId) : received;

		let status: number;
		try {
			status = await send(logsUrl(env.AXIOM_OTLP_URL), body, {
				authorization: `Bearer ${env.AXIOM_INGEST_TOKEN}`,
				"x-axiom-dataset": env.AXIOM_LOGS_DATASET,
			});
		} catch (error) {
			console.warn({
				message: "[log-intake] axiom unreachable",
				error: error instanceof Error ? error.message : String(error),
			});
			return new Response(null, { status: 502 });
		}
		if (status < 200 || status >= 300) {
			console.warn({ message: "[log-intake] axiom refused", status });
			// A sender retries 429 and 5xx; anything else here is our own fault, not its batch's.
			return new Response(null, { status: status === 429 ? 429 : 502 });
		}

		// Only after Axiom took the batch, so a sender's retry does not copy it twice.
		ctx.waitUntil(
			send(logsUrl(env.SAZABI_OTLP_URL), body).catch((error: unknown) => {
				console.warn({
					message: "[log-intake] sazabi copy failed",
					error: error instanceof Error ? error.message : String(error),
				});
			}),
		);
		return Response.json({});
	},
} satisfies ExportedHandler<LogIntakeEnv>;
