import { buildHostRoutingKey } from "@superset/shared/host-routing";
import { isSandboxStopped } from "@superset/shared/sandbox/reach";
import SuperJSON from "superjson";

/**
 * Nothing that speaks host-service answered: the network failed, or the
 * address no longer leads to it (a stopped or moved sandbox). A host-service
 * error response is not this — it means the call reached the host.
 */
export class HostServiceUnreachableError extends Error {
	constructor(
		message: string,
		readonly status: number | null = null,
	) {
		super(message);
	}
}

/** The host answered with an error; `data.code` is its tRPC code when it sent one. */
export class HostServiceError extends Error {
	readonly data: { code?: string };
	constructor(message: string, code: string | undefined) {
		super(message);
		this.data = { code };
	}
}

export function canWakeAndRetry(
	method: "query" | "mutation",
	error: unknown,
): boolean {
	if (!(error instanceof HostServiceUnreachableError)) return false;
	return (
		method === "query" ||
		(error.status !== null && isSandboxStopped({ status: error.status }))
	);
}

export type HostServiceCallOptions =
	| {
			relayUrl: string;
			organizationId: string;
			hostId: string;
			jwt: string;
	  }
	/** host-service inside a cloud workspace's sandbox, through the gate. */
	| { gateUrl: string; ticket: string; workspaceId: string };

export async function hostServiceCall<TOutput>(
	options: HostServiceCallOptions,
	procedure: string,
	method: "query" | "mutation",
	input?: unknown,
): Promise<TOutput> {
	const label =
		"gateUrl" in options
			? `cloud workspace ${options.workspaceId}`
			: `host ${options.hostId}`;
	const baseUrl =
		"gateUrl" in options
			? `${options.gateUrl}/trpc/${procedure}`
			: `${options.relayUrl}/hosts/${buildHostRoutingKey(options.organizationId, options.hostId)}/trpc/${procedure}`;
	const headers: Record<string, string> = {
		authorization: `Bearer ${"gateUrl" in options ? options.ticket : options.jwt}`,
	};

	let url = baseUrl;
	let body: string | undefined;
	if (method === "query") {
		if (input !== undefined) {
			const encoded = encodeURIComponent(
				JSON.stringify(SuperJSON.serialize(input)),
			);
			url = `${baseUrl}?input=${encoded}`;
		}
	} else {
		headers["content-type"] = "application/json";
		body = JSON.stringify(SuperJSON.serialize(input));
	}

	let response: Response;
	try {
		response = await fetch(url, {
			method: method === "query" ? "GET" : "POST",
			headers,
			body,
		});
	} catch (error) {
		throw new HostServiceUnreachableError(
			`${label} could not be reached for ${procedure}: ${String(error)}`,
		);
	}
	const rawBody = await response.text();
	if (!response.ok) {
		const answered = trpcErrorBody(rawBody);
		const message = `${label} returned ${response.status} for ${procedure}: ${answered?.message ?? rawBody.slice(0, 200)}`;
		throw answered
			? new HostServiceError(message, answered.code)
			: new HostServiceUnreachableError(message, response.status);
	}

	type TrpcEnvelope = { result?: { data?: unknown } };
	let parsed: TrpcEnvelope;
	try {
		parsed = JSON.parse(rawBody) as TrpcEnvelope;
	} catch {
		throw new Error(
			`Invalid JSON from ${label} for ${procedure}: ${rawBody.slice(0, 200)}`,
		);
	}

	const data = parsed.result?.data;
	if (data === undefined || data === null) {
		throw new Error(`Malformed response from ${label} for ${procedure}`);
	}
	return SuperJSON.deserialize(
		data as Parameters<typeof SuperJSON.deserialize>[0],
	) as TOutput;
}

/** What a host's tRPC error body says, or `null` if it is not one. */
function trpcErrorBody(
	body: string,
): { code?: string; message?: string } | null {
	let parsed: unknown;
	try {
		parsed = JSON.parse(body);
	} catch {
		return null;
	}
	if (typeof parsed !== "object" || parsed === null || !("error" in parsed)) {
		return null;
	}
	const error = (parsed as { error?: { json?: unknown } }).error;
	const shape = (error?.json ?? error) as {
		message?: unknown;
		data?: { code?: unknown };
	} | null;
	const text = (value: unknown) =>
		typeof value === "string" ? value : undefined;
	return { code: text(shape?.data?.code), message: text(shape?.message) };
}
