import { closeSync, openSync, readSync } from "node:fs";

/** Whether the first `maxBytes` of a file contain `needle`. */
export function fileHeadIncludes(
	path: string,
	needle: string,
	maxBytes: number,
): boolean {
	let fd: number | undefined;
	try {
		fd = openSync(path, "r");
		const buffer = Buffer.allocUnsafe(maxBytes);
		const read = readSync(fd, buffer, 0, maxBytes, 0);
		return buffer.subarray(0, read).includes(needle);
	} catch {
		return false;
	} finally {
		if (fd !== undefined) {
			try {
				closeSync(fd);
			} catch {
				// best effort
			}
		}
	}
}

const INITIAL_HEAD_CHUNK_BYTES = 64 * 1024;

export interface HeadTurn {
	turn: string;
	startByte: number;
	endByte: number;
}

function readChunk(fd: number, size: number, offset: number): Buffer {
	const buffer = Buffer.allocUnsafe(size);
	let filled = 0;
	while (filled < size) {
		const n = readSync(fd, buffer, filled, size - filled, offset + filled);
		if (n === 0) break;
		filled += n;
	}
	return buffer.subarray(0, filled);
}

/**
 * Reads complete lines from the start of a session file up to `maxBytes`,
 * stopping as soon as a parsed turn matches `stopAt`.
 */
export function readHeadTurnsUntil(
	path: string,
	maxBytes: number,
	parseTurns: (raw: string) => string[],
	stopAt: (turn: string) => boolean,
): { turns: HeadTurn[]; matched: HeadTurn | null } {
	let fd: number | undefined;
	try {
		fd = openSync(path, "r");
		const turns: HeadTurn[] = [];
		let offset = 0;
		let step = Math.min(INITIAL_HEAD_CHUNK_BYTES, maxBytes);
		let carry = Buffer.alloc(0);
		let carryStart = 0;

		while (offset < maxBytes) {
			const toRead = Math.min(step, maxBytes - offset);
			const chunk = readChunk(fd, toRead, offset);
			const eof = chunk.length < toRead;
			offset += chunk.length;

			const bytes = carry.length > 0 ? Buffer.concat([carry, chunk]) : chunk;
			let lineStart = 0;
			while (lineStart < bytes.length) {
				const nl = bytes.indexOf(0x0a, lineStart);
				if (nl < 0) break;
				const line = bytes.subarray(lineStart, nl).toString("utf8");
				const startByte = carryStart + lineStart;
				const endByte = carryStart + nl + 1;
				for (const turn of parseTurns(line)) {
					const entry = { turn, startByte, endByte };
					turns.push(entry);
					if (stopAt(turn)) return { turns, matched: entry };
				}
				lineStart = nl + 1;
			}

			carry = Buffer.from(bytes.subarray(lineStart));
			carryStart += lineStart;

			if (eof) {
				if (carry.length > 0) {
					const line = carry.toString("utf8");
					const startByte = carryStart;
					const endByte = carryStart + carry.length;
					for (const turn of parseTurns(line)) {
						const entry = { turn, startByte, endByte };
						turns.push(entry);
						if (stopAt(turn)) return { turns, matched: entry };
					}
				}
				break;
			}
			step = Math.min(step * 4, maxBytes - offset);
		}
		return { turns, matched: null };
	} catch {
		return { turns: [], matched: null };
	} finally {
		if (fd !== undefined) {
			try {
				closeSync(fd);
			} catch {
				// best effort
			}
		}
	}
}
