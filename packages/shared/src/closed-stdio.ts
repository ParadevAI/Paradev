interface ErrorEmitter {
	on(event: "error", listener: (error: NodeJS.ErrnoException) => void): unknown;
}

const CLOSED_READER_CODES = new Set(["EPIPE", "EIO"]);

/**
 * Node's console guards stdio errors only during the synchronous write, but a
 * stream emits EPIPE/EIO on the next tick, so a gone reader surfaces as an
 * uncaughtException. Keep a listener attached for the process lifetime.
 */
export function ignoreClosedStdio(
	streams: ErrorEmitter[] = [process.stdout, process.stderr],
): void {
	for (const stream of streams) {
		stream.on("error", (error) => {
			if (error.code && CLOSED_READER_CODES.has(error.code)) return;
			throw error;
		});
	}
}
