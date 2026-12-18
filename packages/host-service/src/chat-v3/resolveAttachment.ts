import { readFile } from "node:fs/promises";
import type { ResolveAttachment } from "@superset/chat-runtime";
import { MAX_INLINE_ATTACHMENT_BYTES } from "@superset/shared/attachment-limits";
import type { AttachmentUploadResult } from "../trpc/router/attachments";
import {
	handOutAttachment,
	handOutAttachmentByFileId,
} from "../trpc/router/attachments/storage";

const MAX_INLINE_TEXT_BYTES = 64 * 1024;
const TEXT_MEDIA_TYPE =
	/^(?:text\/|application\/(?:json|xml|yaml|javascript|[^;]+\+(?:json|xml))(?:;|$))/i;

/**
 * One resolver for every adapter. A part names where it lives: `fileId` is a
 * cloud workspace's storage object, cached in this box's store or pulled into
 * it now (a recreated box has an empty store); `attachmentId` is the store
 * entry itself.
 */
export function createAttachmentResolver({
	importCloud,
	report,
}: {
	importCloud: (fileIds: string[]) => Promise<AttachmentUploadResult[]>;
	report: (error: unknown) => void;
}): ResolveAttachment {
	const fromCloud = async (fileId: string) => {
		const cached = handOutAttachmentByFileId(fileId);
		if (cached) return cached;
		const [imported] = await importCloud([fileId]);
		return imported ? handOutAttachment(imported.attachmentId) : null;
	};

	return async (part, inline) => {
		try {
			const found = part.fileId
				? await fromCloud(part.fileId)
				: part.attachmentId
					? handOutAttachment(part.attachmentId)
					: null;
			if (!found) return null;
			const { mediaType: mimeType, sizeBytes } = found.metadata;
			const { path } = found;
			const fits =
				inline && inline.usedBytes + sizeBytes <= MAX_INLINE_ATTACHMENT_BYTES;
			const audio = fits && inline.audio && mimeType.startsWith("audio/");
			if (mimeType.startsWith("image/") || audio) {
				return {
					path,
					mimeType,
					data: (await readFile(path)).toString("base64"),
				};
			}
			if (
				fits &&
				inline.text &&
				sizeBytes <= MAX_INLINE_TEXT_BYTES &&
				TEXT_MEDIA_TYPE.test(mimeType)
			) {
				const text = await readFile(path, "utf8");
				if (!text.includes("\uFFFD") && !text.includes("\0"))
					return { path, mimeType, data: "", text };
			}
			return { path, mimeType, data: "" };
		} catch (error) {
			report(error);
			return null;
		}
	};
}
