import type { workspaceTrpc } from "@superset/workspace-client";
import { VIDEO_CHUNK_BYTES } from "shared/workspace-video";

export async function prepareVideo({
	client,
	workspaceId,
	root,
	path,
	signal,
}: {
	client: ReturnType<typeof workspaceTrpc.useUtils>["client"];
	workspaceId: string;
	root: string;
	path: string;
	signal: AbortSignal;
}) {
	const parts = path.split("/");
	const separator = root.includes("\\") ? "\\" : "/";
	const base = root.replace(/[\\/]+$/, "");
	const paths = parts.map((_, i) =>
		[base, ...parts.slice(0, i + 1)].join(separator),
	);
	async function inspectFile() {
		const entries = await Promise.all(
			paths.map((absolutePath) =>
				client.filesystem.getMetadata.query(
					{ workspaceId, absolutePath },
					{ signal },
				),
			),
		);
		const file = entries.pop();
		if (
			!file?.size ||
			file.kind !== "file" ||
			entries.some((entry) => entry?.kind !== "directory")
		)
			throw new Error("Invalid workspace video");
		return {
			size: file.size,
			revision: file.revision,
			createdAt: file.createdAt,
			absolutePath: file.absolutePath,
		};
	}
	const file = await inspectFile();
	async function checkRevision() {
		const current = await inspectFile();
		if (
			current.revision !== file.revision ||
			current.createdAt !== file.createdAt ||
			current.size !== file.size
		)
			throw new Error("Video changed during playback");
	}
	const size = file.size;
	signal.throwIfAborted();
	async function read(offset: number, length: number) {
		signal.throwIfAborted();
		if (
			offset < 0 ||
			length < 1 ||
			length > VIDEO_CHUNK_BYTES ||
			offset + length > size
		)
			throw new Error("Invalid video range");
		await checkRevision();
		const result = await client.filesystem.readFile.query(
			{
				workspaceId,
				absolutePath: file.absolutePath,
				offset,
				maxBytes: length,
			},
			{ signal },
		);
		if (
			result.kind !== "bytes" ||
			result.revision !== file.revision ||
			result.byteLength !== length
		)
			throw new Error("Video changed during playback");
		await checkRevision();
		return result.content;
	}
	return { path, size, read };
}

export async function openVideo(input: Parameters<typeof prepareVideo>[0]) {
	const { path, size, read } = await prepareVideo(input);
	input.signal.throwIfAborted();
	return window.App.openWorkspaceVideo(path, size, read);
}
