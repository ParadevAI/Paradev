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
	async function read(offset: number, length: number) {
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
		const result = await client.filesystem.readChatVideo.query(
			{ ...input, range: { revision, offset, length } },
			{ signal },
		);
		signal.throwIfAborted();
		if (
			!result?.content ||
			result.revision !== revision ||
			result.size !== size ||
			decodedLength(result.content) !== length
		)
			throw new Error("Video changed during playback");
		return result.content;
	}
	return { path, size, read };
}

export async function openVideo(input: VideoInput) {
	const { path, size, read } = await prepareVideo(input);
	input.signal.throwIfAborted();
	return window.App.openWorkspaceVideo(path, size, read);
}
