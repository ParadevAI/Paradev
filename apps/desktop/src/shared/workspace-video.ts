export const WORKSPACE_VIDEO_SCHEME = "paradev-video";
export const WORKSPACE_VIDEO_CHANNEL = "workspace-video:register";
export const VIDEO_CHUNK_BYTES = 2 * 1024 * 1024;

export type ReadVideoChunk = (
	offset: number,
	length: number,
) => Promise<string>;
