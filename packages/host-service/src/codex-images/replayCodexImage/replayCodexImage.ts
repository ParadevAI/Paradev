import type { AttachmentPart } from "@superset/chat-runtime";
import { MAX_INLINE_ATTACHMENT_BYTES } from "@superset/shared/attachment-limits";
import { v5 as uuidv5 } from "uuid";
import {
	handOutAttachment,
	writeAttachment,
} from "../../trpc/router/attachments/storage";

const REPLAY_IMAGE_NAMESPACE = "24d84b9a-8bb7-437f-814d-a1348ae513dc";

// codex-acp replays each inline image as its own text block.
const IMAGE_LINK =
	/^\[@image\]\(data:image\/(png|jpeg|gif|webp);base64,([A-Za-z0-9+/]+={0,2})\)$/;

export function replayCodexImage(
	text: string,
	baseDirOverride?: string,
): AttachmentPart | null {
	const match = IMAGE_LINK.exec(text);
	if (!match) return null;
	const [, format, data] = match;
	if (!data || data.length % 4 !== 0) return null;
	const sizeBytes = Buffer.byteLength(data, "base64");
	if (sizeBytes > MAX_INLINE_ATTACHMENT_BYTES) return null;
	const mimeType = `image/${format}`;
	const name = `image.${format}`;
	const attachmentId = uuidv5(Buffer.from(text), REPLAY_IMAGE_NAMESPACE);
	try {
		const stored = handOutAttachment(attachmentId, baseDirOverride);
		if (!stored) {
			const now = Date.now();
			writeAttachment(
				Buffer.from(data, "base64"),
				{
					attachmentId,
					mediaType: mimeType,
					originalFilename: name,
					sizeBytes,
					createdAt: now,
					lastUsedAt: now,
				},
				baseDirOverride,
			);
		}
		return { type: "attachment", attachmentId, mimeType, name, sizeBytes };
	} catch (error) {
		console.warn("[codex-images] could not restore a replayed image", error);
		return null;
	}
}
