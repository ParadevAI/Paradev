import type {
	AttachmentPart,
	AttachmentRoute,
} from "../../../../../../../../utils/sendAttachmentsToWorkspace";

export type StartUpload = (
	file: File,
	index: number,
	signal: AbortSignal,
) => Promise<AttachmentPart>;

/** Storage deletes an upload no send anchored after a day, so reuse stops well before that. */
export const MAX_REUSE_AGE_MS = 12 * 60 * 60 * 1000;

type Upload = {
	route: AttachmentRoute;
	part: Promise<AttachmentPart>;
	abort: AbortController;
	startedAt: number;
	status: "uploading" | "done" | "failed";
	claimed: boolean;
};

/**
 * Uploads that start when a file is attached, so a send rarely waits for
 * one. Keyed by the File, which stays the same object when a draft is
 * restored or the composer remounts. A failed upload is not retried here:
 * the send uploads it again.
 */
export class AttachmentUploads {
	private running = new Map<File, Upload>();
	private settled = new WeakMap<File, Upload>();
	private listeners = new Set<() => void>();
	private inFlight: ReadonlySet<File> = new Set();

	constructor(private readonly now: () => number = Date.now) {}

	/**
	 * Aborts running uploads of files no longer attached. With a target, also
	 * starts each attached file that has no usable upload to its route.
	 */
	sync(
		files: readonly File[],
		target?: { route: AttachmentRoute; start: StartUpload },
	) {
		const attached = new Set(files);
		let changed = false;
		for (const [file, upload] of this.running) {
			if (upload.claimed) continue;
			if (attached.has(file) && (!target || upload.route === target.route))
				continue;
			upload.abort.abort();
			this.running.delete(file);
			changed = true;
		}
		if (target) {
			for (const [index, file] of files.entries()) {
				if (this.running.has(file) || this.usable(file, target.route)) continue;
				this.begin(file, index, target);
				changed = true;
			}
		}
		if (changed) this.notify();
	}

	/** The upload a send can reuse for `file`, kept running even if the file is detached. */
	claim(
		file: File,
		route: AttachmentRoute,
	): Promise<AttachmentPart> | undefined {
		const upload = this.running.get(file);
		if (upload?.route === route) {
			upload.claimed = true;
			return upload.part;
		}
		const done = this.settled.get(file);
		return done && this.usable(file, route) && done.status === "done"
			? done.part
			: undefined;
	}

	abortAll() {
		for (const upload of this.running.values()) {
			if (!upload.claimed) upload.abort.abort();
		}
		this.running.clear();
		this.settled = new WeakMap();
		this.notify();
	}

	uploading = (): ReadonlySet<File> => this.inFlight;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};

	private usable(file: File, route: AttachmentRoute): boolean {
		const upload = this.settled.get(file);
		return (
			upload?.route === route &&
			(upload.status === "failed" ||
				this.now() - upload.startedAt < MAX_REUSE_AGE_MS)
		);
	}

	private begin(
		file: File,
		index: number,
		{ route, start }: { route: AttachmentRoute; start: StartUpload },
	) {
		const abort = new AbortController();
		const upload: Upload = {
			route,
			abort,
			startedAt: this.now(),
			status: "uploading",
			claimed: false,
			part: start(file, index, abort.signal),
		};
		this.running.set(file, upload);
		upload.part.then(
			() => this.settle(file, upload, "done"),
			() => this.settle(file, upload, "failed"),
		);
	}

	private settle(file: File, upload: Upload, status: Upload["status"]) {
		upload.status = status;
		if (this.running.get(file) !== upload) return;
		this.running.delete(file);
		this.settled.set(file, upload);
		this.notify();
	}

	private notify() {
		this.inFlight = new Set(this.running.keys());
		for (const listener of this.listeners) listener();
	}
}
