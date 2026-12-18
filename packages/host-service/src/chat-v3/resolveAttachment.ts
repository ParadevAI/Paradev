import { open, readFile } from "node:fs/promises";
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

async function readInline(path: string, limit: number): Promise<Buffer | null> {
	const file = await open(path, "r");
	try {
		const { size } = await file.stat();
		if (size > limit) return null;
		const buffer = Buffer.allocUnsafe(size + 1);
		let offset = 0;
		while (offset < buffer.length) {
			const { bytesRead } = await file.read(
				buffer,
				offset,
				buffer.length - offset,
			);
			if (!bytesRead) return buffer.subarray(0, offset);
			offset += bytesRead;
		}
		return null;
	} finally {
		await file.close();
	}
}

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
			const link = { path, mimeType, data: "" };
			if (mimeType.startsWith("image/")) {
				return {
					path,
					mimeType,
					data: (await readFile(path)).toString("base64"),
				};
			}
			if (!inline) return link;
			const audio = inline.audio && mimeType.startsWith("audio/");
			if (!audio && !(inline.text && TEXT_MEDIA_TYPE.test(mimeType)))
				return link;
			const remaining = MAX_INLINE_ATTACHMENT_BYTES - inline.usedBytes;
			const limit = audio
				? remaining
				: Math.min(remaining, MAX_INLINE_TEXT_BYTES);
			if (sizeBytes > limit) return link;
			const bytes = await readInline(path, limit).catch((error) => {
				report(error);
				return null;
			});
			if (!bytes) return link;
			if (audio) return { path, mimeType, data: bytes.toString("base64") };
			const text = bytes.toString("utf8");
			return text.includes("\uFFFD") || text.includes("\0")
				? link
				: { ...link, text };
		} catch (error) {
			report(error);
			return null;
		}
	};
}
