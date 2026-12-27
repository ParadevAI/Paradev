import {
	MAX_CHAT_IMAGE_BYTES,
	MAX_THUMBNAIL_BYTES,
} from "@superset/shared/attachment-limits";
import { workspaceTrpc } from "@superset/workspace-client";
import { useQuery } from "@tanstack/react-query";
import { useLayoutEffect, useState } from "react";
import { decodeBase64 } from "../../../../../../../../state/fileDocumentStore";
import { useChatPaneActions } from "../../../../providers/ChatPaneActionsProvider";

export type ChatImageSource =
	| { status: "loading" }
	| { status: "error" }
	| { status: "too-large" }
	| { status: "ready"; src: string };

function useImageBlob(
	input: { workspaceId: string; absolutePath: string; maxBytes: number },
	{ mimeType, enabled }: { mimeType: string; enabled: boolean },
) {
	const { client } = workspaceTrpc.useUtils();
	return useQuery({
		queryKey: ["chat-image", input, mimeType],
		queryFn: async ({ signal }) => {
			const file = await client.filesystem.readFile.query(input, { signal });
			if (file.kind !== "bytes") throw new Error("Expected image bytes");
			if (file.exceededLimit) return "too-large";
			return new Blob([decodeBase64(file.content) as BlobPart], {
				type: mimeType,
			});
		},
		staleTime: Number.POSITIVE_INFINITY,
		retry: false,
		enabled,
	});
}

/**
 * The bytes behind a transcript image as an object URL. The thumbnail read is
 * capped; `full` follows it with the larger read for a file over the cap, so
 * a thumbnail and the overlay showing the same file share one cached read.
 */
export { MAX_THUMBNAIL_BYTES };

export function useChatImageSource(
	image: { path: string; mimeType: string } | null,
	{ full }: { full: boolean },
): ChatImageSource {
	const { workspaceId } = useChatPaneActions();
	const workspaceQuery = workspaceTrpc.workspace.get.useQuery(
		{ id: workspaceId ?? "" },
		{ enabled: Boolean(workspaceId) },
	);
	const worktreePath = workspaceQuery.data?.worktreePath;
	const absolutePath = `${worktreePath}/${image?.path}`;
	const located = Boolean(workspaceId && worktreePath && image);
	const mimeType = image?.mimeType ?? "";
	const thumbnail = useImageBlob(
		{
			workspaceId: workspaceId ?? "",
			absolutePath,
			maxBytes: MAX_THUMBNAIL_BYTES,
		},
		{ mimeType, enabled: located },
	);
	const readsPreview = full && thumbnail.data === "too-large";
	const preview = useImageBlob(
		{
			workspaceId: workspaceId ?? "",
			absolutePath,
			maxBytes: MAX_CHAT_IMAGE_BYTES,
		},
		{ mimeType, enabled: located && readsPreview },
	);
	const read = readsPreview ? preview : thumbnail;
	const blob = read.data instanceof Blob ? read.data : null;
	const [shown, setShown] = useState<{ blob: Blob; url: string }>();
	useLayoutEffect(() => {
		if (!blob) return;
		const url = URL.createObjectURL(blob);
		setShown({ blob, url });
		return () => {
			URL.revokeObjectURL(url);
			setShown(undefined);
		};
	}, [blob]);

	if (!workspaceId || !image) return { status: "error" };
	if (workspaceQuery.isError) return { status: "error" };
	if (workspaceQuery.isSuccess && !worktreePath) return { status: "error" };
	if (read.isError) return { status: "error" };
	if (read.data === "too-large")
		return { status: full ? "error" : "too-large" };
	if (!blob || shown?.blob !== blob) return { status: "loading" };
	return { status: "ready", src: shown.url };
}
