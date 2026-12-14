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
const BOX_CLAIMED_KEYS = [
	SANDBOX_TELEMETRY_KEYS.organizationId,
	SANDBOX_TELEMETRY_KEYS.bootId,
];
const ID_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;
const REFUSAL_LOG_EVERY_MS = 60_000;
const REFUSAL_LOG_KEYS = 1_000;

type RefusalReason =
	| "no_credential"
	| "bad_credential"
	| "rate_limited"
	| "too_large"
	| "not_otlp_logs";

const lastRefusalLog = new Map<string, number>();

/** At most one line a minute for each reason and workspace in an isolate: a box over its rate retries. */
function refused(
	status: number,
	reason: RefusalReason,
	workspaceId: string | null,
): Response {
	const key = `${reason}:${workspaceId ?? ""}`;
	const now = Date.now();
	const last = lastRefusalLog.get(key);
	if (last === undefined || now - last >= REFUSAL_LOG_EVERY_MS) {
		if (lastRefusalLog.size >= REFUSAL_LOG_KEYS) lastRefusalLog.clear();
		lastRefusalLog.set(key, now);
		console.warn({ event: "log_intake.refused", status, reason, workspaceId });
	}
	return new Response(null, { status });
}

function errorText(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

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

/** The workspace a `<workspaceId>.<host secret>` credential names, and whether it proves it. */
async function workspaceOf(
	request: Request,
	gateSecret: string,
): Promise<{ workspaceId: string; proven: boolean } | null> {
	const credential = request.headers.get(SANDBOX_API_CREDENTIAL_HEADER);
	const dot = credential?.indexOf(".") ?? -1;
	if (!credential || dot <= 0) return null;
	const workspaceId = credential.slice(0, dot);
	const expected = await sandboxHostSecret(gateSecret, workspaceId);
	return {
		workspaceId,
		proven: sameText(credential.slice(dot + 1), expected),
	};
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

function claimedId(holder: Attributed | undefined, key: string): string | null {
	const value = holder?.attributes?.find((attribute) => attribute.key === key)
		?.value as { stringValue?: unknown } | undefined;
	return typeof value?.stringValue === "string" &&
		ID_SHAPE.test(value.stringValue)
		? value.stringValue
		: null;
}

/**
 * A box names its own workspace only through its credential, never the body:
 * every tenant key it wrote, at any level, is dropped before ours is added.
 * The organization and boot are the box's own word, kept from its resource
 * only; the credential cannot prove them.
 */
function stampBox(logs: OtlpLogs, workspaceId: string): string {
	for (const entry of logs.resourceLogs) {
		const claimed = BOX_CLAIMED_KEYS.flatMap((key) => {
			const id = claimedId(entry.resource, key);
			return id ? [{ key, value: { stringValue: id } }] : [];
		});
		const resource = withoutReserved(entry.resource);
		resource.attributes?.push(...claimed, {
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
		const credential = trusted
			? null
			: await workspaceOf(request, env.SANDBOX_GATE_SECRET);
		if (!trusted && !credential?.proven) {
			const named = credential?.workspaceId ?? "";
			return credential
				? refused(401, "bad_credential", ID_SHAPE.test(named) ? named : null)
				: refused(401, "no_credential", null);
		}
		const workspaceId = credential?.workspaceId ?? null;
		if (workspaceId) {
			const { success } = await env.WORKSPACE_LIMIT.limit({ key: workspaceId });
			if (!success) return refused(429, "rate_limited", workspaceId);
		}
		if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
			return refused(413, "too_large", workspaceId);
		}
		const received = await readCapped(request, MAX_BODY_BYTES);
		if (received === null) return refused(413, "too_large", workspaceId);
		const logs = parseOtlpLogs(received);
		if (!logs) return refused(400, "not_otlp_logs", workspaceId);
		const body = workspaceId ? stampBox(logs, workspaceId) : received;

		let status: number;
		try {
			status = await send(logsUrl(env.AXIOM_OTLP_URL), body, {
				authorization: `Bearer ${env.AXIOM_INGEST_TOKEN}`,
				"x-axiom-dataset": env.AXIOM_LOGS_DATASET,
			});
		} catch (error) {
			console.error({
				event: "log_intake.axiom_failed",
				workspaceId,
				error: errorText(error),
			});
			return new Response(null, { status: 502 });
		}
		if (status < 200 || status >= 300) {
			console.error({ event: "log_intake.axiom_failed", workspaceId, status });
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
