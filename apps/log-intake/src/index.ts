import { assertEnv, type LogIntakeEnv } from "./env";

const MAX_BODY_BYTES = 1_000_000;
const FORWARD_TIMEOUT_MS = 10_000;

function logsUrl(origin: string): string {
	return new URL("v1/logs", origin.endsWith("/") ? origin : `${origin}/`).href;
}

function isOtlpLogs(body: string): boolean {
	try {
		const parsed: unknown = JSON.parse(body);
		return (
			typeof parsed === "object" &&
			parsed !== null &&
			Array.isArray((parsed as { resourceLogs?: unknown }).resourceLogs)
		);
	} catch {
		return false;
	}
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
 * OTLP/HTTP JSON logs from hosts and cloud boxes, which hold no vendor
 * credential. Each batch goes to Axiom and to Sazabi; the sender hears Axiom's
 * answer, so it retries on that alone.
 */
export default {
	async fetch(request, env, ctx): Promise<Response> {
		assertEnv(env);
		if (new URL(request.url).pathname !== "/v1/logs") {
			return new Response(null, { status: 404 });
		}
		if (request.method !== "POST") return new Response(null, { status: 405 });
		if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) {
			return new Response(null, { status: 413 });
		}
		const body = await request.text();
		if (body.length > MAX_BODY_BYTES)
			return new Response(null, { status: 413 });
		if (!isOtlpLogs(body)) return new Response(null, { status: 400 });

		ctx.waitUntil(
			send(logsUrl(env.SAZABI_OTLP_URL), body).catch((error: unknown) => {
				console.warn({
					message: "[log-intake] sazabi copy failed",
					error: error instanceof Error ? error.message : String(error),
				});
			}),
		);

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
		if (status >= 200 && status < 300) return Response.json({});
		console.warn({ message: "[log-intake] axiom refused", status });
		// A sender retries 429 and 5xx; anything else here is our own fault, not its batch's.
		return new Response(null, { status: status === 429 ? 429 : 502 });
	},
} satisfies ExportedHandler<LogIntakeEnv>;
