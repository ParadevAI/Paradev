export const WORKSPACE_VIDEO_SCHEME = "paradev-video";
export const WORKSPACE_VIDEO_CHANNEL = "workspace-video:register";
export { CHAT_VIDEO_CHUNK_BYTES as VIDEO_CHUNK_BYTES } from "@superset/shared/media-files";

export type ReadVideoChunk = (
	offset: number,
	length: number,
	id: number,
) => Promise<string>;
