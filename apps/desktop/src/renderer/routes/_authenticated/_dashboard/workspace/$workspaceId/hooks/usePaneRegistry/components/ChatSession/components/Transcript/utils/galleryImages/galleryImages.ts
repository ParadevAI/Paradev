import { transcriptItemKey, userMessageText } from "@superset/chat/core";
import type {
	AgentMessage,
	Item,
	ToolCall,
	UserContent,
	UserMessage,
} from "@superset/chat/protocol";
import { isImageAttachment } from "@superset/chat/protocol";
import type { AttachmentPart } from "../../../../../../utils/sendAttachmentsToWorkspace";
import { isPreviewable } from "../../../../utils/attachmentSource";
import {
	attachmentDisplayName,
	parseAttachmentTags,
} from "../../../../utils/attachmentTags";
import type { TranscriptRow } from "../transcriptRows";

export type GalleryImage = {
	id: string;
	mimeType: string;
	filename: string;
	alt?: string | undefined;
} & (
	| {
			/** Relative to the worktree, as the item names it. */
			path: string;
	  }
	| {
			part: AttachmentPart;
	  }
);

/** `owner` is the transcript key of the item that shows the image. */
export function galleryImageId(owner: string, path: string): string {
	return JSON.stringify([owner, path]);
}

/** Null for a part the preview cannot show: not an image, or too large. */
export function partGalleryImage(
	owner: string,
	part: AttachmentPart,
): GalleryImage | null {
	if (!isPreviewable(part)) return null;
	return {
		id: JSON.stringify([owner, "part", part.fileId ?? part.attachmentId]),
		part,
		mimeType: part.mimeType,
		filename: part.name,
	};
}

function userImages(
	owner: string,
	content: readonly UserContent[],
): GalleryImage[] {
	const tagged = parseAttachmentTags(userMessageText({ content }))
		.attachments.filter((attachment) => attachment.type.startsWith("image/"))
		.map((attachment) => ({
			id: galleryImageId(owner, attachment.path),
			path: attachment.path,
			mimeType: attachment.type,
			filename: attachmentDisplayName(attachment),
		}));
	const parts = content.flatMap((part) => {
		const image =
			part.type === "attachment" ? partGalleryImage(owner, part) : null;
		return image ? [image] : [];
	});
	return [...tagged, ...parts];
}

function itemImages(item: Item): GalleryImage[] {
	const owner = transcriptItemKey(item);
	switch (item.kind) {
		case "user_message":
			return userImages(owner, (item as UserMessage).content);
		case "agent_message":
		case "tool_call":
			return ((item as AgentMessage | ToolCall).attachments ?? [])
				.filter(isImageAttachment)
				.map((image) => ({
					id: galleryImageId(owner, image.path),
					path: image.path,
					mimeType: image.mimeType,
					filename: image.path.split("/").pop() ?? image.path,
					alt: image.alt,
				}));
		default:
			return [];
	}
}

function rowItems(row: TranscriptRow): Item[] {
	switch (row.kind) {
		case "item":
			return [row.item];
		case "tool_run":
			return row.items;
		case "outbox":
			return [
				{
					id: row.entry.clientId,
					kind: "user_message",
					clientId: row.entry.clientId,
					startedAtMs: 0,
					content: row.entry.content,
				} satisfies UserMessage,
			];
		default:
			return [];
	}
}

/**
 * The images the items of one row show, in reading order. A row shows each
 * path once, so a run that reads the same file twice contributes one entry,
 * owned by the first call that carried it.
 */
export function itemGalleryImages(items: readonly Item[]): GalleryImage[] {
	const seen = new Set<string>();
	return items.flatMap(itemImages).filter((image) => {
		const key = "path" in image ? image.path : image.id;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/** Every image the transcript shows, in reading order. */
export function galleryImages(rows: readonly TranscriptRow[]): GalleryImage[] {
	return rows.flatMap((row) => itemGalleryImages(rowItems(row)));
}
