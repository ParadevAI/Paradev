export interface AttachmentUploadOptions {
	headers: Record<string, string>;
	signal: AbortSignal;
	onProgress: (progress: { bytesSent: number; totalBytes: number }) => void;
}

export interface AttachmentFile {
	/** 0 when the file cannot be read. */
	size: number;
	/** PUTs the bytes to a presigned URL. */
	upload: (
		url: string,
		options: AttachmentUploadOptions,
	) => Promise<{ status: number }>;
}

export type OpenAttachmentFile = (uri: string) => Promise<AttachmentFile>;

/** The size on disk, read synchronously; 0 when it cannot be measured. */
export type AttachmentSize = (uri: string) => number;

/** The bytes as base64, read when a host needs them. */
export type ReadAttachmentBase64 = (uri: string) => Promise<string>;

/** Removes a file this app wrote and no longer needs. Never throws. */
export type DiscardAttachmentFile = (uri: string) => void;
