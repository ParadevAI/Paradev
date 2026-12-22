import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MAX_INLINE_ATTACHMENT_BYTES } from "@superset/shared/attachment-limits";
import type { AttachmentUploadResult } from "../trpc/router/attachments";
import {
	type AttachmentMetadata,
	getAttachmentFilePath,
	indexAttachmentFileId,
	writeAttachment,
} from "../trpc/router/attachments/storage";
import { createAttachmentResolver } from "./resolveAttachment";

let manifestDir: string;

beforeEach(() => {
	manifestDir = mkdtempSync(join(tmpdir(), "superset-resolve-attachment-"));
	process.env.HOST_MANIFEST_DIR = manifestDir;
});

afterEach(() => {
	rmSync(manifestDir, { recursive: true, force: true });
	delete process.env.HOST_MANIFEST_DIR;
});

function store(fields: Partial<AttachmentMetadata> = {}): AttachmentMetadata {
	const metadata: AttachmentMetadata = {
		attachmentId: crypto.randomUUID(),
		mediaType: "image/png",
		sizeBytes: 3,
		createdAt: 0,
		...fields,
	};
	writeAttachment(new Uint8Array([1, 2, 3]), metadata);
	if (metadata.fileId)
		indexAttachmentFileId({ ...metadata, fileId: metadata.fileId });
	return metadata;
}

function resolverWith(
	importCloud: (fileIds: string[]) => Promise<AttachmentUploadResult[]>,
) {
	const imports: string[][] = [];
	const reported: unknown[] = [];
	const resolve = createAttachmentResolver({
		importCloud: (fileIds) => {
			imports.push(fileIds);
			return importCloud(fileIds);
		},
		report: (error) => reported.push(error),
	});
	return { resolve, imports, reported };
}

const part = (ids: { attachmentId?: string; fileId?: string }) => ({
	type: "attachment" as const,
	...ids,
	name: "shot.png",
	mimeType: "image/png",
});

const noImport = async () => {
	throw new Error("should not import");
};

describe("createAttachmentResolver", () => {
	it("reads a host part from the store by its attachmentId", async () => {
		const entry = store();
		const { resolve } = resolverWith(noImport);
		expect(await resolve(part({ attachmentId: entry.attachmentId }))).toEqual({
			path: expect.stringContaining(entry.attachmentId),
			mimeType: "image/png",
			data: Buffer.from([1, 2, 3]).toString("base64"),
		});
	});

	it("serves a cloud part from the box's cached copy without importing", async () => {
		const fileId = crypto.randomUUID();
		const entry = store({ fileId });
		const { resolve, imports } = resolverWith(noImport);

		const file = await resolve(part({ fileId }));
		expect(file?.path).toContain(entry.attachmentId);
		expect(imports).toEqual([]);
	});

	it("imports a cloud part into an empty store, as on a recreated box", async () => {
		const fileId = crypto.randomUUID();
		const { resolve, imports } = resolverWith(async () => {
			const entry = store({ fileId });
			return [
				{
					attachmentId: entry.attachmentId,
					fileId,
					mediaType: entry.mediaType,
					sizeBytes: entry.sizeBytes,
				},
			];
		});

		const file = await resolve(part({ fileId }));
		expect(imports).toEqual([[fileId]]);
		expect(file?.mimeType).toBe("image/png");
	});

	it("prefers the fileId when a part carries both", async () => {
		const fileId = crypto.randomUUID();
		const cloudCopy = store({ fileId });
		const hostEntry = store();
		const { resolve } = resolverWith(noImport);

		const file = await resolve(
			part({ attachmentId: hostEntry.attachmentId, fileId }),
		);
		expect(file?.path).toContain(cloudCopy.attachmentId);
	});

	it("gives null for an id the store does not have", async () => {
		const { resolve, reported } = resolverWith(noImport);
		expect(
			await resolve(part({ attachmentId: crypto.randomUUID() })),
		).toBeNull();
		expect(reported).toEqual([]);
	});

	it("reports an import that fails and gives null", async () => {
		const failure = new Error("storage down");
		const { resolve, reported } = resolverWith(async () => {
			throw failure;
		});
		expect(await resolve(part({ fileId: crypto.randomUUID() }))).toBeNull();
		expect(reported).toEqual([failure]);
	});

	it("reads small text and audio only when the adapter asks for them", async () => {
		const { resolve } = resolverWith(noImport);
		const inline = { audio: true, text: true, usedBytes: 0 };
		const text = store({ mediaType: "text/plain" });
		const file = part({ attachmentId: text.attachmentId });
		expect((await resolve(file))?.text).toBeUndefined();
		expect((await resolve(file, inline))?.text).toBe("\u0001\u0002\u0003");
		const audio = part({
			attachmentId: store({ mediaType: "audio/wav" }).attachmentId,
		});
		expect((await resolve(audio))?.data).toBe("");
		expect((await resolve(audio, inline))?.data).toBe("AQID");
	});

	it("links files that would exceed the prompt budget before reading them", async () => {
		const { resolve } = resolverWith(noImport);
		for (const mediaType of ["audio/wav", "text/plain"]) {
			const { attachmentId } = store({ mediaType });
			const result = await resolve(part({ attachmentId }), {
				audio: true,
				text: true,
				usedBytes: MAX_INLINE_ATTACHMENT_BYTES - 2,
			});
			expect(result?.data).toBe("");
			expect(result?.text).toBeUndefined();
		}
	});

	it("checks the bytes on disk when a file has grown since upload", async () => {
		const { resolve } = resolverWith(noImport);
		for (const mediaType of ["text/plain", "audio/wav"]) {
			const { attachmentId } = store({ mediaType, sizeBytes: 1 });
			const result = await resolve(part({ attachmentId }), {
				audio: true,
				text: true,
				usedBytes: MAX_INLINE_ATTACHMENT_BYTES - 2,
			});
			expect(result?.data).toBe("");
			expect(result?.text).toBeUndefined();
		}
	});

	it("keeps the resolved link and reports a failed inline read", async () => {
		const { resolve, reported } = resolverWith(noImport);
		const { attachmentId, mediaType } = store({ mediaType: "text/plain" });
		const path = getAttachmentFilePath(attachmentId, mediaType);
		rmSync(path);
		mkdirSync(path);
		const result = await resolve(part({ attachmentId }), {
			audio: false,
			text: true,
			usedBytes: 0,
		});
		expect(reported).toHaveLength(1);
		expect(result).toEqual({ path, mimeType: mediaType, data: "" });
	});

	it("keeps large text and audio as file links", async () => {
		const { resolve } = resolverWith(noImport);
		for (const mediaType of ["text/plain", "audio/wav"]) {
			const { attachmentId } = store({
				mediaType,
				sizeBytes: 100 * 1024 * 1024,
			});
			const result = await resolve(part({ attachmentId }), {
				usedBytes: 0,
				audio: true,
				text: true,
			});
			expect(result?.data).toBe("");
			expect(result?.text).toBeUndefined();
		}
	});

	it("hands a non-image over by path, without reading its bytes", async () => {
		const entry = store({ mediaType: "application/pdf" });
		const { resolve } = resolverWith(noImport);
		expect(
			(await resolve(part({ attachmentId: entry.attachmentId })))?.data,
		).toBe("");
	});
});
