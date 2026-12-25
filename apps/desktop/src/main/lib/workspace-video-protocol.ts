import { randomUUID } from "node:crypto";
import type { IpcMain, MessagePortMain, Session } from "electron";
import { getVideoMimeType, isPreviewableVideoFile } from "shared/file-types";
import {
	VIDEO_CHUNK_BYTES,
	WORKSPACE_VIDEO_CHANNEL,
	WORKSPACE_VIDEO_SCHEME,
} from "shared/workspace-video";

type Video = {
	size: number;
	mime: string;
	onError: () => void;
	read: (
		offset: number,
		length: number,
		signal: AbortSignal,
	) => Promise<Uint8Array>;
};

export function videoResponse(
	request: Request,
	{ size, mime, read, onError }: Video,
): Response {
	const range = request.headers.get("Range");
	const match = range?.match(/^bytes=(\d*)-(\d*)$/i);
	const start =
		match && !match[1]
			? Math.max(0, size - Number(match[2]))
			: Number(match?.[1] ?? 0);
	const end =
		match?.[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
	if ((range !== null && !match) || start > end) {
		return new Response(null, {
			status: 416,
			headers: { "Content-Range": `bytes */${size}` },
		});
	}
	let offset = start;
	const abort = new AbortController();
	const signal = AbortSignal.any([request.signal, abort.signal]);
	const body = new ReadableStream({
		cancel() {
			abort.abort();
		},
		async pull(controller) {
			const length = Math.min(VIDEO_CHUNK_BYTES, end - offset + 1);
			try {
				const bytes = await read(offset, length, signal);
				if (bytes.length !== length) throw new Error("Incomplete video range");
				controller.enqueue(bytes);
				offset += length;
				if (offset > end) controller.close();
			} catch (error) {
				if (!signal.aborted) onError();
				throw error;
			}
		},
	});
	return new Response(body, {
		status: range ? 206 : 200,
		headers: {
			"Accept-Ranges": "bytes",
			"Content-Type": mime,
			"Content-Length": String(end - start + 1),
			...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {}),
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}

function connectReader(
	port: MessagePortMain,
	onClose: () => void,
): Video["read"] {
	let nextId = 0;
	const pending = new Map<number, (data: unknown) => void>();
	port.on("message", ({ data }) => pending.get(data?.id)?.(data.content));
	port.on("close", () => {
		onClose();
		for (const finish of pending.values()) finish(null);
	});
	port.start();
	return (offset, length, signal) =>
		new Promise((resolve, reject) => {
			signal.throwIfAborted();
			const id = nextId++;
			function cancel() {
				pending.get(id)?.(null);
				port.postMessage({ id, cancel: true });
			}
			const timeout = setTimeout(cancel, 35_000);
			signal.addEventListener("abort", cancel, { once: true });
			pending.set(id, (content) => {
				clearTimeout(timeout);
				signal.removeEventListener("abort", cancel);
				pending.delete(id);
				if (typeof content === "string") {
					resolve(Buffer.from(content, "base64"));
				} else {
					reject(new Error("Could not read workspace video"));
				}
			});
			port.postMessage({ id, offset, length });
		});
}

export function registerWorkspaceVideos(ipc: IpcMain, session: Session) {
	const videos = new Map<string, Video>();
	ipc.on(WORKSPACE_VIDEO_CHANNEL, (event, input) => {
		const { path, size } = input ?? {};
		const [port] = event.ports ?? [];
		if (!port) return;
		if (
			event.sender.session !== session ||
			event.senderFrame !== event.sender.mainFrame ||
			typeof path !== "string" ||
			!isPreviewableVideoFile(path) ||
			!Number.isSafeInteger(size) ||
			size <= 0
		) {
			port.postMessage(null);
			port.close();
			return;
		}
		const url = `${WORKSPACE_VIDEO_SCHEME}://${randomUUID()}/`;
		const read = connectReader(port, () => videos.delete(url));
		videos.set(url, {
			size,
			mime: getVideoMimeType(path) ?? "video/mp4",
			read,
			onError: () => port.postMessage({ failed: true }),
		});
		port.postMessage(url);
	});
	session.protocol.handle(WORKSPACE_VIDEO_SCHEME, (request) => {
		const video = videos.get(request.url);
		return video && request.method === "GET"
			? videoResponse(request, video)
			: new Response(null, { status: 404 });
	});
}
