import { TRPCError } from "@trpc/server";
import { attachErrorDiagnostics } from "../../trpc/error-diagnostics";
import type { BrowserBridgeConfig } from "../../types";

export interface BridgeResponse {
	ok: boolean;
	status: number;
	body: unknown;
}

/** One authenticated loopback call to the desktop bridge. */
export async function bridgeFetch(
	config: BrowserBridgeConfig,
	method: "GET" | "POST",
	path: string,
	body: unknown,
	unreachableLabel: string,
): Promise<BridgeResponse> {
	let res: Response;
	const startedAt = performance.now();
	try {
		res = await fetch(`${config.url}${path}`, {
			method,
			headers: {
				Authorization: `Bearer ${config.secret}`,
				...(body ? { "Content-Type": "application/json" } : {}),
			},
			body: body ? JSON.stringify(body) : undefined,
		});
	} catch (err) {
		const error = new TRPCError({
			code: "INTERNAL_SERVER_ERROR",
			message: `${unreachableLabel} unreachable: ${
				err instanceof Error ? err.message : String(err)
			}`,
		});
		attachErrorDiagnostics(error, {
			network_error: networkErrorDetail(err),
			elapsed_ms: Math.round(performance.now() - startedAt),
		});
		throw error;
	}
	const parsed = await res.json().catch(() => ({}));
	return { ok: res.ok, status: res.status, body: parsed };
}

/** undici's "fetch failed" keeps the socket error (ECONNREFUSED, UND_ERR_HEADERS_TIMEOUT, ...) on `cause`. */
function networkErrorDetail(err: unknown): string | undefined {
	const cause = (err as { cause?: { code?: unknown; message?: unknown } })
		?.cause;
	if (typeof cause?.code === "string") return cause.code;
	return typeof cause?.message === "string" ? cause.message : undefined;
}

export function bridgeErrorDetail(body: unknown): string | undefined {
	const error = (body as { error?: unknown } | null)?.error;
	return typeof error === "string" ? error : undefined;
}
