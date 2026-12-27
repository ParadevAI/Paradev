import type { workspaceTrpc } from "@superset/workspace-client";
import { VIDEO_CHUNK_BYTES } from "shared/workspace-video";

type VideoInput = {
	client: ReturnType<typeof workspaceTrpc.useUtils>["client"];
	workspaceId: string;
	path: string;
	signal: AbortSignal;
};

function decodedLength(content: string) {
	const padding = content.endsWith("==") ? 2 : content.endsWith("=") ? 1 : 0;
	return (content.length / 4) * 3 - padding;
}

export async function prepareVideo({
	client,
	workspaceId,
	path,
	signal,
}: VideoInput) {
	signal.throwIfAborted();
	const input = { workspaceId, path };
	const file = await client.filesystem.readChatVideo.query(input, { signal });
	signal.throwIfAborted();
	if (!file) throw new Error("Invalid workspace video");
	const { size, revision } = file;
	const pending = new Map<number, AbortController>();
	async function read(offset: number, length: number, id: number) {
		signal.throwIfAborted();
		if (
			!Number.isSafeInteger(offset) ||
			!Number.isSafeInteger(length) ||
			offset < 0 ||
			length < 1 ||
			length > VIDEO_CHUNK_BYTES ||
			offset > size - length
		)
			throw new Error("Invalid video range");
		const controller = new AbortController();
		pending.set(id, controller);
		const rangeSignal = AbortSignal.any([signal, controller.signal]);
		try {
			const result = await client.filesystem.readChatVideo.query(
				{ ...input, range: { revision, offset, length } },
				{ signal: rangeSignal },
			);
			rangeSignal.throwIfAborted();
			if (
				!result?.content ||
				result.revision !== revision ||
				result.size !== size ||
				decodedLength(result.content) !== length
			)
				throw new Error("Video changed during playback");
			return result.content;
		} finally {
			pending.delete(id);
		}
	}
	return { path, size, read, cancel: (id: number) => pending.get(id)?.abort() };
}

export async function openVideo(input: VideoInput, onError: () => void) {
	const { path, size, read, cancel } = await prepareVideo(input);
	input.signal.throwIfAborted();
	return window.App.openWorkspaceVideo(path, size, read, cancel, onError);
}
