import type { IncomingMessage, ServerResponse } from "node:http";
import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";

export class BodyTooLargeError extends Error {
	constructor(readonly maxBytes: number) {
		super(`The request body is larger than ${maxBytes} bytes.`);
		this.name = "BodyTooLargeError";
	}
}

async function readBody(
	req: IncomingMessage,
	maxBytes: number,
): Promise<Buffer> {
	const chunks: Buffer[] = [];
	let size = 0;
	for await (const chunk of req) {
		size += (chunk as Buffer).length;
		if (size > maxBytes) throw new BodyTooLargeError(maxBytes);
		chunks.push(chunk as Buffer);
	}
	return Buffer.concat(chunks);
}

export async function toWebRequest(
	req: IncomingMessage,
	opts: { maxBytes?: number } = {},
): Promise<Request> {
	const headers = new Headers();
	for (const [name, value] of Object.entries(req.headers)) {
		if (typeof value === "string") headers.set(name, value);
		else if (value) for (const v of value) headers.append(name, v);
	}
	const hasBody = req.method !== "GET" && req.method !== "HEAD";
	return new Request(new URL(req.url ?? "/", "http://box").href, {
		method: req.method,
		headers,
		body: hasBody
			? new Uint8Array(
					await readBody(req, opts.maxBytes ?? Number.POSITIVE_INFINITY),
				)
			: undefined,
	});
}

/** Writes a fetch Response to a node response, streaming its body (an SSE stream stays open while it runs). */
export async function sendWebResponse(
	res: ServerResponse,
	response: Response,
): Promise<void> {
	res.writeHead(response.status, Object.fromEntries(response.headers));
	if (!response.body) {
		res.end();
		return;
	}
	const body = Readable.fromWeb(response.body as NodeReadableStream);
	res.on("close", () => body.destroy());
	await new Promise<void>((resolve, reject) => {
		body.on("error", reject);
		body.pipe(res).on("finish", resolve).on("close", resolve);
	});
}

export function bearerToken(request: Request): string | null {
	return bearerFromHeader(request.headers.get("authorization"));
}

export function bearerFromHeader(
	value: string | string[] | null | undefined,
): string | null {
	if (typeof value !== "string") return null;
	return /^Bearer\s+(\S+)$/i.exec(value)?.[1] ?? null;
}
