import type {
	AttachmentPart,
	AttachmentRoute,
} from "../../../../../../../../utils/sendAttachmentsToWorkspace";

export type StartUpload = (
	file: File,
	index: number,
	signal: AbortSignal,
) => Promise<AttachmentPart>;

type Upload = {
	route: AttachmentRoute;
	part: Promise<AttachmentPart>;
	abort: AbortController;
	status: "uploading" | "done" | "failed";
};

/**
 * Uploads that start when a file is attached, so a send rarely waits for
 * one. Keyed by the File, which stays the same object when a draft is
 * restored. A failed upload is not retried here: the send uploads it again.
 */
export class AttachmentUploads {
	private uploads = new Map<File, Upload>();
	private listeners = new Set<() => void>();
	private inFlight: ReadonlySet<File> = new Set();

	sync(files: readonly File[], route: AttachmentRoute, start: StartUpload) {
		const attached = new Set(files);
		let changed = false;
		for (const [file, upload] of this.uploads) {
			if (attached.has(file) && upload.route === route) continue;
			upload.abort.abort();
			this.uploads.delete(file);
			changed = true;
		}
		for (const [index, file] of files.entries()) {
			if (this.uploads.has(file)) continue;
			this.begin(file, index, route, start);
			changed = true;
		}
		if (changed) this.notify();
	}

	/** Hands a file's upload to the send, so no later sync aborts it. */
	claim(
		file: File,
		route: AttachmentRoute,
	): Promise<AttachmentPart> | undefined {
		const upload = this.uploads.get(file);
		if (!upload) return undefined;
		this.uploads.delete(file);
		this.notify();
		if (upload.route === route && upload.status !== "failed")
			return upload.part;
		upload.abort.abort();
		return undefined;
	}

	abortAll() {
		for (const upload of this.uploads.values()) upload.abort.abort();
		this.uploads.clear();
		this.notify();
	}

	uploading = (): ReadonlySet<File> => this.inFlight;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	private begin(
		file: File,
		index: number,
		route: AttachmentRoute,
		start: StartUpload,
	) {
		const abort = new AbortController();
		const upload: Upload = {
			route,
			abort,
			status: "uploading",
			part: start(file, index, abort.signal),
		};
		this.uploads.set(file, upload);
		upload.part.then(
			() => this.settle(file, upload, "done"),
			() => this.settle(file, upload, "failed"),
		);
	}

	private settle(file: File, upload: Upload, status: Upload["status"]) {
		upload.status = status;
		if (this.uploads.get(file) === upload) this.notify();
	}

	private notify() {
		this.inFlight = new Set(
			[...this.uploads]
				.filter(([, upload]) => upload.status === "uploading")
				.map(([file]) => file),
		);
		for (const listener of this.listeners) listener();
	}
}
