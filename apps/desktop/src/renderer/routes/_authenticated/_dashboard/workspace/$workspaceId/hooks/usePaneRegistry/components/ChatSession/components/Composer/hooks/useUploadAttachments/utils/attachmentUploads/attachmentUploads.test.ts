import { describe, expect, it } from "bun:test";
import type { AttachmentPart } from "../../../../../../../../utils/sendAttachmentsToWorkspace";
import {
	AttachmentUploads,
	MAX_REUSE_AGE_MS,
	type StartUpload,
} from "./attachmentUploads";

const png = (name: string) =>
	new File([new Uint8Array(4)], name, { type: "image/png" });

const partFor = (file: File): AttachmentPart => ({
	type: "attachment",
	fileId: crypto.randomUUID(),
	name: file.name,
	mimeType: file.type,
});

function controlledStart() {
	const started: Array<{
		file: File;
		signal: AbortSignal;
		resolve: () => void;
		reject: () => void;
	}> = [];
	const start: StartUpload = (file, _index, signal) =>
		new Promise((resolve, reject) => {
			started.push({
				file,
				signal,
				resolve: () => resolve(partFor(file)),
				reject: () => reject(new Error("network")),
			});
		});
	return { cloud: { route: "cloud" as const, start }, started };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AttachmentUploads", () => {
	it("starts one upload per attached file, however often the draft changes", () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		const b = png("b.png");
		uploads.sync([a], cloud);
		uploads.sync([a], cloud);
		uploads.sync([a, b], cloud);
		expect(started.map((entry) => entry.file)).toEqual([a, b]);
		expect([...uploads.uploading()]).toEqual([a, b]);
	});

	it("a file is no longer uploading once its upload finishes, and the send reuses it", async () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], cloud);
		started[0]?.resolve();
		await settle();
		expect(uploads.uploading().size).toBe(0);
		expect((await uploads.claim(a, "cloud"))?.name).toBe("a.png");
	});

	it("aborts the upload of a file removed from the composer", () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], cloud);
		uploads.sync([], cloud);
		expect(started[0]?.signal.aborted).toBe(true);
		expect(uploads.uploading().size).toBe(0);
	});

	it("keeps a finished upload through a remount that first reports an empty draft", async () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], cloud);
		started[0]?.resolve();
		await settle();
		uploads.sync([], cloud);
		uploads.sync([a], cloud);
		expect(started).toHaveLength(1);
		expect(uploads.claim(a, "cloud")).toBeDefined();
	});

	it("a claimed upload survives the stale draft change that follows the send", () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], cloud);
		uploads.claim(a, "cloud");
		uploads.sync([a], cloud);
		uploads.sync([], cloud);
		expect(started).toHaveLength(1);
		expect(started[0]?.signal.aborted).toBe(false);
	});

	it("does not hand a failed upload to the send, nor retry it on the next change", async () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], cloud);
		started[0]?.reject();
		await settle();
		uploads.sync([a], cloud);
		expect(started).toHaveLength(1);
		expect(uploads.claim(a, "cloud")).toBeUndefined();
	});

	it("uploads again once a finished upload is too old to reuse", async () => {
		let now = 0;
		const uploads = new AttachmentUploads(() => now);
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], cloud);
		started[0]?.resolve();
		await settle();
		now = MAX_REUSE_AGE_MS;
		expect(uploads.claim(a, "cloud")).toBeUndefined();
		uploads.sync([a], cloud);
		expect(started).toHaveLength(2);
	});

	it("uploads again when the workspace's route changes", () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], { ...cloud, route: "remote" });
		uploads.sync([a], cloud);
		expect(started[0]?.signal.aborted).toBe(true);
		expect(started).toHaveLength(2);
		expect(uploads.claim(a, "remote")).toBeUndefined();
	});

	it("with no route, aborts only the uploads of removed files", () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		const b = png("b.png");
		uploads.sync([a, b], cloud);
		uploads.sync([a]);
		expect(started.map((entry) => entry.signal.aborted)).toEqual([false, true]);
	});

	it("abortAll stops every unclaimed upload", () => {
		const uploads = new AttachmentUploads();
		const { cloud, started } = controlledStart();
		const a = png("a.png");
		const b = png("b.png");
		uploads.sync([a, b], cloud);
		uploads.claim(b, "cloud");
		uploads.abortAll();
		expect(started.map((entry) => entry.signal.aborted)).toEqual([true, false]);
		expect(uploads.uploading().size).toBe(0);
	});
});
