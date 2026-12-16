import { useQuery } from "@tanstack/react-query";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import type { AttachmentPart } from "../../../../../../utils/sendAttachmentsToWorkspace";
import {
	attachmentSourceKey,
	createCloudUrlResolver,
	isPreviewable,
	isThumbnailable,
	readAttachmentSource,
} from "../../../../utils/attachmentSource";
import type { ChatImageSource } from "../useChatImageSource";

const resolveCloudUrl = createCloudUrlResolver((fileIds) =>
	apiTrpcClient.attachment.resolveEach.mutate({ fileIds }),
);

const HOUR_MS = 60 * 60 * 1000;

export type HostAttachmentRead = (
	attachmentId: string,
) => Promise<{ mediaType: string; data: string }>;

/**
 * A data URL of an image part. Only `full` reads a part over the thumbnail
 * cap. Without `hostRead`, only parts stored in the cloud can show.
 */
export function useAttachmentSource(
	part: AttachmentPart | null,
	hostRead: HostAttachmentRead | null,
	{ full }: { full: boolean },
): ChatImageSource {
	const readable =
		part !== null &&
		isPreviewable(part) &&
		Boolean(part.fileId || (hostRead && part.attachmentId));
	const withinCap = part !== null && (full || isThumbnailable(part));
	const query = useQuery({
		queryKey: part ? attachmentSourceKey(part) : ["attachment", "none"],
		enabled: readable && withinCap,
		staleTime: Number.POSITIVE_INFINITY,
		gcTime: HOUR_MS,
		retry: 1,
		queryFn: () => {
			if (!part) return null;
			return readAttachmentSource(part, {
				cloudUrl: resolveCloudUrl,
				fetchBlob: async (url) => {
					const response = await fetch(url);
					return response.ok ? response.blob() : null;
				},
				hostRead: (attachmentId) => {
					if (!hostRead) throw new Error("No workspace host to read from");
					return hostRead(attachmentId);
				},
			});
		},
	});
	if (!readable) return { status: "error" };
	if (!withinCap) return { status: "too-large" };
	if (query.isPending) return { status: "loading" };
	return query.data
		? { status: "ready", src: query.data }
		: { status: "error" };
}
