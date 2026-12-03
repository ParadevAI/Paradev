import { describe, expect, it } from "bun:test";
import type { AttachmentPart } from "../../../../../../../../utils/sendAttachmentsToWorkspace";
import { AttachmentUploads, type StartUpload } from "./attachmentUploads";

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
	return { start, started };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("AttachmentUploads", () => {
	it("starts one upload per attached file, however often the draft changes", () => {
		const uploads = new AttachmentUploads();
		const { start, started } = controlledStart();
		const a = png("a.png");
		const b = png("b.png");
		uploads.sync([a], "cloud", start);
		uploads.sync([a], "cloud", start);
		uploads.sync([a, b], "cloud", start);
		expect(started.map((entry) => entry.file)).toEqual([a, b]);
		expect([...uploads.uploading()]).toEqual([a, b]);
	});

	it("a file is no longer uploading once its upload finishes", async () => {
		const uploads = new AttachmentUploads();
		const { start, started } = controlledStart();
		const a = png("a.png");
		let notified = 0;
		uploads.subscribe(() => notified++);
		uploads.sync([a], "cloud", start);
		started[0]?.resolve();
		await settle();
		expect(uploads.uploading().size).toBe(0);
		expect(notified).toBe(2);
	});

	it("aborts the upload of a file removed from the composer", () => {
		const uploads = new AttachmentUploads();
		const { start, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], "cloud", start);
		uploads.sync([], "cloud", start);
		expect(started[0]?.signal.aborted).toBe(true);
		expect(uploads.uploading().size).toBe(0);
	});

	it("hands a claimed upload to the send, and a later sync does not abort it", async () => {
		const uploads = new AttachmentUploads();
		const { start, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], "cloud", start);
		const claimed = uploads.claim(a, "cloud");
		uploads.sync([], "cloud", start);
		expect(started[0]?.signal.aborted).toBe(false);
		started[0]?.resolve();
		expect((await claimed)?.name).toBe("a.png");
	});

	it("does not hand a failed upload to the send, nor retry it on the next change", async () => {
		const uploads = new AttachmentUploads();
		const { start, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], "cloud", start);
		started[0]?.reject();
		await settle();
		uploads.sync([a], "cloud", start);
		expect(started).toHaveLength(1);
		expect(uploads.claim(a, "cloud")).toBeUndefined();
	});

	it("uploads again when the workspace's route changes", () => {
		const uploads = new AttachmentUploads();
		const { start, started } = controlledStart();
		const a = png("a.png");
		uploads.sync([a], "remote", start);
		uploads.sync([a], "cloud", start);
		expect(started[0]?.signal.aborted).toBe(true);
		expect(started).toHaveLength(2);
		expect(uploads.claim(a, "remote")).toBeUndefined();
	});
});
