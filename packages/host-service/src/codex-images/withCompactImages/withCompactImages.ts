import type { ResolveAttachment } from "@superset/chat-runtime";
import { compactImage } from "../compactImage";

/** Hands out large images in a smaller encoding. The stored file is not changed. */
export function withCompactImages(
	resolveAttachment: ResolveAttachment,
): ResolveAttachment {
	return async (part, inline) => {
		const attachment = await resolveAttachment(part, inline);
		if (!attachment?.mimeType.startsWith("image/")) return attachment;
		const compact = await compactImage(attachment.path).catch((error) => {
			console.warn("[codex-images] could not make an image smaller", error);
			return null;
		});
		if (!compact) return attachment;
		return {
			...attachment,
			path: compact.path,
			mimeType: compact.mimeType,
			data: compact.bytes.toString("base64"),
		};
	};
}
