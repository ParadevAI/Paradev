const DROPPED_REQUEST_HEADERS = [
	"authorization",
	"host",
	"connection",
	"content-length",
	"accept-encoding",
];
const DROPPED_RESPONSE_HEADERS = [
	"connection",
	"content-length",
	"content-encoding",
	"transfer-encoding",
];

export interface UrlServerConfig {
	url: string;
	headers?: Record<string, string>;
}

/** Sends an MCP request on from the box to a remote server, with the entry's headers in place of the caller's token. */
export async function proxyMcpRequest(
	request: Request,
	config: UrlServerConfig,
	resolveHeader: (value: string) => string,
): Promise<Response> {
	const headers = new Headers(request.headers);
	for (const name of DROPPED_REQUEST_HEADERS) headers.delete(name);
	for (const [name, value] of Object.entries(config.headers ?? {}))
		headers.set(name, resolveHeader(value));
	const hasBody = request.method !== "GET" && request.method !== "HEAD";
	const upstream = await fetch(config.url, {
		method: request.method,
		headers,
		body: hasBody ? await request.arrayBuffer() : undefined,
		signal: request.signal,
		redirect: "manual",
	});
	const responseHeaders = new Headers(upstream.headers);
	for (const name of DROPPED_RESPONSE_HEADERS) responseHeaders.delete(name);
	return new Response(upstream.body, {
		status: upstream.status,
		headers: responseHeaders,
	});
}
