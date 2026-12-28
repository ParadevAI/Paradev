import {
	containsClearScrollbackSequence,
	extractContentAfterClear,
} from "../../terminal-escape-filter";
import {
	HistoryReader,
	HistoryWriter,
	MAX_PENDING_WRITE_BYTES,
	truncateUtf8ToLastBytes,
} from "../../terminal-history";
import { MAX_HISTORY_SCROLLBACK_BYTES } from "./constants";
import type { SessionInfo } from "./types";

interface Recording {
	open?: () => Promise<HistoryWriter>;
	writer?: HistoryWriter;
	pendingBytes: number;
	pending: string[];
}

export class HistoryManager {
	private recordings = new Map<string, Recording>();
	private diskQueues = new Map<string, Promise<void>>();

	private queueDiskStep(
		paneId: string,
		step: () => Promise<void>,
	): Promise<void> {
		const previous = this.diskQueues.get(paneId) ?? Promise.resolve();
		const next = previous.then(step).catch((error) => {
			console.error(
				`[HistoryManager] History operation failed for ${paneId}:`,
				error,
			);
		});
		this.diskQueues.set(paneId, next);
		next.then(() => {
			if (this.diskQueues.get(paneId) === next) this.diskQueues.delete(paneId);
		});
		return next;
	}

	async initHistoryWriter({
		paneId,
		workspaceId,
		cwd,
		cols,
		rows,
		initialScrollback,
	}: {
		paneId: string;
		workspaceId: string;
		cwd: string;
		cols: number;
		rows: number;
		initialScrollback?: string;
	}): Promise<void> {
		let safeScrollback = initialScrollback;
		if (initialScrollback !== undefined) {
			if (typeof initialScrollback !== "string") {
				console.warn(
					`[HistoryManager] initialScrollback for ${paneId} is not a string, ignoring`,
				);
				safeScrollback = undefined;
			} else {
				const initialScrollbackBytes = Buffer.byteLength(
					initialScrollback,
					"utf8",
				);
				if (initialScrollbackBytes > MAX_HISTORY_SCROLLBACK_BYTES) {
					console.warn(
						`[HistoryManager] initialScrollback for ${paneId} too large (${initialScrollbackBytes} bytes), truncating to ${MAX_HISTORY_SCROLLBACK_BYTES}`,
					);
					safeScrollback = truncateUtf8ToLastBytes(
						initialScrollback,
						MAX_HISTORY_SCROLLBACK_BYTES,
					);
				}
			}
		}

		const open = async () => {
			const writer = new HistoryWriter(workspaceId, paneId, cwd, cols, rows);
			await writer.init(safeScrollback);
			return writer;
		};
		const current = this.recordings.get(paneId);
		if (current) {
			current.pending.length = 0;
			current.pendingBytes = 0;
			if (current.open) {
				current.open = open;
				return this.diskQueues.get(paneId);
			}
			this.closeHistoryWriter(paneId);
		}

		const recording: Recording = { open, pending: [], pendingBytes: 0 };
		this.recordings.set(paneId, recording);
		await this.queueDiskStep(paneId, async () => {
			if (!recording.open) return;
			const start = recording.open;
			recording.open = undefined;
			try {
				const writer = await start();
				recording.writer = writer;
				for (const data of recording.pending) writer.write(data);
				recording.pending.length = 0;
			} catch (error) {
				if (this.recordings.get(paneId) === recording) {
					this.recordings.delete(paneId);
				}
				throw error;
			}
		});
	}

	writeToHistory(
		paneId: string,
		data: string,
		getSession: () => SessionInfo | undefined,
	): void {
		const recording = this.recordings.get(paneId);
		if (!recording) return;

		if (containsClearScrollbackSequence(data)) {
			const session = getSession();
			if (session) {
				const contentAfterClear = extractContentAfterClear(data);
				this.initHistoryWriter({
					paneId,
					workspaceId: session.workspaceId,
					cwd: session.cwd,
					cols: session.cols,
					rows: session.rows,
					initialScrollback: contentAfterClear || undefined,
				}).catch((error) => {
					console.warn(
						`[HistoryManager] Failed to reinitialize history writer for ${paneId}:`,
						error,
					);
				});
			}
			return;
		}

		if (recording.writer) {
			recording.writer.write(data);
			return;
		}
		const bytes = Buffer.byteLength(data);
		if (!bytes || recording.pendingBytes + bytes > MAX_PENDING_WRITE_BYTES) {
			return;
		}
		recording.pendingBytes += bytes;
		recording.pending.push(data);
	}

	closeHistoryWriter(paneId: string, exitCode?: number): void {
		const recording = this.recordings.get(paneId);
		if (!recording) return;
		this.recordings.delete(paneId);
		this.queueDiskStep(paneId, async () => {
			await recording.writer?.close(exitCode);
		});
	}

	async cleanupHistory(paneId: string, workspaceId: string): Promise<void> {
		this.closeHistoryWriter(paneId);
		await this.queueDiskStep(paneId, () =>
			new HistoryReader(workspaceId, paneId).cleanup(),
		);
	}

	isRecording(paneId: string): boolean {
		return this.recordings.has(paneId);
	}

	async resetAll(sessions: Map<string, SessionInfo>): Promise<void> {
		for (const paneId of this.recordings.keys()) {
			const session = sessions.get(paneId);
			if (!session?.isAlive || !session.persistHistory)
				this.closeHistoryWriter(paneId);
		}
		const initPromises = [...this.diskQueues.values()];
		for (const [paneId, session] of sessions.entries()) {
			if (!session.isAlive || !session.persistHistory) continue;
			initPromises.push(
				this.initHistoryWriter({
					paneId,
					workspaceId: session.workspaceId,
					cwd: session.cwd,
					cols: session.cols,
					rows: session.rows,
					initialScrollback: undefined,
				}).catch((error) => {
					console.warn(
						`[HistoryManager] Failed to reinitialize history for ${paneId}:`,
						error,
					);
				}),
			);
		}
		await Promise.all(initPromises);
	}

	async cleanup(): Promise<void> {
		this.closeAllSync();
		await Promise.all(this.diskQueues.values());
	}

	forceCloseAll(): Promise<void> {
		return this.cleanup();
	}

	closeAllSync(): void {
		for (const paneId of this.recordings.keys()) {
			this.closeHistoryWriter(paneId);
		}
	}
}
