import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import {
	TRANSCRIPT_MIDDLE_OMITTED_NOTICE,
	TRANSCRIPT_TRUNCATION_NOTICE,
} from "@superset/shared/session-handoff";

/**
 * First bite off the end of a session file. Tool results and screenshots make
 * up most of one, so a fixed tail can hold only a handful of turns of a
 * session whose whole conversation fits the budget; the read widens from here
 * until the budget is met or the file runs out.
 */
const INITIAL_TAIL_BYTES = 4 * 1024 * 1024;
/**
 * The read runs synchronously on the host's event loop, so it stops widening
 * here. Past it the oldest turns go unread rather than the host stalling for
 * seconds on a session of hundreds of megabytes.
 */
const MAX_TAIL_BYTES = 128 * 1024 * 1024;
const HEAD_CHUNK_BYTES = 256 * 1024;
const MAX_HEAD_BYTES = 2 * 1024 * 1024;
const MIN_HEAD_AND_TAIL_CHARS = 500;
const MAX_HEAD_SHARE = 0.25;
const MAX_HEAD_CHARS = 8_000;
const CORRECTION_CUES =
	/^(?:no\b|wait\b|actually\b|stop\b)|\b(?:instead|don't|do not|never|rather|correction|switch to|wrong|forgot|make sure|must not)\b/i;

function withOpenedFile<T>(
	path: string,
	fn: (fd: number, size: number) => T | null,
): T | null {
	let fd: number;
	try {
		fd = openSync(path, "r");
	} catch {
		return null;
	}
	try {
		return fn(fd, fstatSync(fd).size);
	} catch {
		return null;
	} finally {
		try {
			closeSync(fd);
		} catch {
			// best effort
		}
	}
}

interface TailReadResult {
	turnBatches: string[][];
	reachedStart: boolean;
	tailCompleteStart: number;
}

function readTailBatches(
	fd: number,
	size: number,
	maxChars: number,
	parseTurns: (raw: string) => string[],
): TailReadResult {
	const turnBatches: string[][] = [];
	let chars = 0;
	let end = size;
	let window = INITIAL_TAIL_BYTES;
	let partialLine = Buffer.alloc(0);
	let reachedStart = end === 0;
	let completeStart = end;

	while (end > 0) {
		const start = Math.max(0, size - window);
		const chunk = Buffer.allocUnsafe(end - start);
		let read: number;
		try {
			read = readSync(fd, chunk, 0, chunk.length, start);
		} catch {
			reachedStart = false;
			break;
		}
		if (read < chunk.length) {
			reachedStart = false;
			break;
		}
		const bytes = Buffer.concat([chunk, partialLine]);
		let complete = bytes;
		let batchCompleteStart = start;
		if (start > 0) {
			const firstBreak = bytes.indexOf(0x0a);
			partialLine = firstBreak < 0 ? bytes : bytes.subarray(0, firstBreak);
			complete =
				firstBreak < 0 ? Buffer.alloc(0) : bytes.subarray(firstBreak + 1);
			batchCompleteStart =
				firstBreak < 0 ? completeStart : start + firstBreak + 1;
		}
		completeStart = batchCompleteStart;
		const parsed = parseTurns(complete.toString("utf8"));
		const older = parsed.join("\n\n");
		if (older) {
			turnBatches.unshift(parsed);
			chars += older.length;
		}
		end = start;
		if (chars >= maxChars || window >= MAX_TAIL_BYTES) {
			reachedStart = end === 0;
			break;
		}
		window = Math.min(window * 4, MAX_TAIL_BYTES);
	}
	if (end === 0 && completeStart === 0) {
		reachedStart = true;
	}
	return { turnBatches, reachedStart, tailCompleteStart: completeStart };
}

function readHeadUserTurns(
	fd: number,
	byteLimit: number,
	targetChars: number,
	parseTurns: (raw: string) => string[],
): string[] {
	const limit = Math.min(byteLimit, MAX_HEAD_BYTES);
	if (limit <= 0) return [];
	const userTurns: string[] = [];
	let userChars = 0;
	let offset = 0;
	let partial = Buffer.alloc(0);

	while (offset < limit) {
		const toRead = Math.min(HEAD_CHUNK_BYTES, limit - offset);
		const chunk = Buffer.allocUnsafe(toRead);
		let read: number;
		try {
			read = readSync(fd, chunk, 0, toRead, offset);
		} catch {
			break;
		}
		if (read <= 0) break;
		const data = Buffer.concat([partial, chunk.subarray(0, read)]);
		offset += read;
		const lastBreak = data.lastIndexOf(0x0a);
		if (lastBreak < 0) {
			partial = data;
			continue;
		}
		partial = data.subarray(lastBreak + 1);
		const complete = data.subarray(0, lastBreak + 1).toString("utf8");
		for (const turn of parseTurns(complete)) {
			if (!isUserTurn(turn)) continue;
			userTurns.push(turn);
			userChars += turn.length + 2;
		}
		if (userTurns.length > 0 && userChars >= targetChars * 2) break;
		if (read < toRead) break;
	}
	return userTurns;
}

function isUserTurn(turn: string): boolean {
	return turn.startsWith("User: ");
}

function slicePrefixSafe(text: string, maxChars: number): string {
	if (maxChars <= 0) return "";
	if (text.length <= maxChars) return text;
	if (maxChars <= 3) {
		let cut = text.slice(0, maxChars);
		const last = cut.charCodeAt(cut.length - 1);
		if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
		return cut;
	}
	let prefix = text.slice(0, maxChars - 3);
	const last = prefix.charCodeAt(prefix.length - 1);
	if (last >= 0xd800 && last <= 0xdbff) prefix = prefix.slice(0, -1);
	return `${prefix}...`;
}

function sliceSuffixSafe(text: string, maxChars: number): string {
	if (maxChars <= 0) return "";
	if (text.length <= maxChars) return text;
	const tail = text.slice(-maxChars);
	const first = tail.charCodeAt(0);
	return first >= 0xdc00 && first <= 0xdfff ? tail.slice(1) : tail;
}

interface IndexedTurn {
	index: number;
	text: string;
}

function selectHeadUserTurns(
	candidates: IndexedTurn[],
	headBudget: number,
): IndexedTurn[] {
	if (candidates.length === 0 || headBudget <= 0) return [];
	const first = candidates[0] as IndexedTurn;
	const firstText =
		first.text.length <= headBudget
			? first.text
			: slicePrefixSafe(first.text, headBudget);
	const chosen = new Map<number, IndexedTurn>([
		[first.index, { index: first.index, text: firstText }],
	]);
	let used = firstText.length;

	const corrections: IndexedTurn[] = [];
	const others: IndexedTurn[] = [];
	for (const candidate of candidates.slice(1)) {
		const body = candidate.text.replace(/^User:\s*/i, "");
		if (CORRECTION_CUES.test(body)) corrections.push(candidate);
		else others.push(candidate);
	}
	for (const candidate of [...corrections, ...others]) {
		const extra = candidate.text.length + 2;
		if (used + extra > headBudget) continue;
		chosen.set(candidate.index, candidate);
		used += extra;
	}

	return [...chosen.values()].sort((a, b) => a.index - b.index);
}

function fitTailTurns(
	turns: string[],
	maxChars: number,
	minIndex = 0,
	prefixNotice = "",
): { startIndex: number; text: string } {
	if (maxChars <= 0 || minIndex >= turns.length) {
		return { startIndex: turns.length, text: "" };
	}
	const effectivePrefix =
		prefixNotice && maxChars > prefixNotice.length + 1 ? prefixNotice : "";
	const budget = effectivePrefix ? maxChars - effectivePrefix.length : maxChars;
	const kept: string[] = [];
	let used = 0;
	let startIndex = turns.length;

	for (let i = turns.length - 1; i >= minIndex; i--) {
		const turn = turns[i] as string;
		const sep = kept.length > 0 ? 2 : 0;
		if (used + sep + turn.length > budget) break;
		kept.unshift(turn);
		used += sep + turn.length;
		startIndex = i;
	}

	if (kept.length === 0) {
		const newest = turns.at(-1) as string;
		return {
			startIndex: turns.length - 1,
			text: `${effectivePrefix}${sliceSuffixSafe(newest, budget)}`,
		};
	}

	return {
		startIndex,
		text: `${effectivePrefix}${kept.join("\n\n")}`,
	};
}

/**
 * The newest turns of a session file, joined, reading only as far back as it
 * takes to fill `maxChars`. Each widening reads just the bytes before the
 * last one, and a line the boundary cut waits for the next read to complete
 * it. Lines are split as bytes, so a boundary inside a multi-byte character
 * never decodes.
 *
 * One descriptor serves every read, so a file replaced mid-read cannot mix
 * two files. A read that fails or comes back short means the file changed
 * under it: the bytes would not join the line already carried, so widening
 * stops and keeps what the earlier reads found.
 */
export function readTurnsFromTail(
	path: string,
	maxChars: number,
	parseTurns: (raw: string) => string[],
): string | null {
	return withOpenedFile(path, (fd, size) => {
		const { turnBatches } = readTailBatches(fd, size, maxChars, parseTurns);
		return turnBatches.map((batch) => batch.join("\n\n")).join("\n\n") || null;
	});
}

/**
 * Bounded handoff transcript that preserves the opening user request and key
 * early follow-up turns alongside the newest conversation turns when a long
 * session exceeds `maxChars`. Short sessions that fit whole within `maxChars`
 * are returned verbatim without extra markers.
 */
export function readTurnsForHandoff(
	path: string,
	maxChars: number,
	parseTurns: (raw: string) => string[],
): string | null {
	if (maxChars <= 0) return null;
	return withOpenedFile(path, (fd, size) => {
		const { turnBatches, reachedStart, tailCompleteStart } = readTailBatches(
			fd,
			size,
			maxChars,
			parseTurns,
		);
		const allTailTurns = turnBatches.flat();
		if (allTailTurns.length === 0) return null;
		const fullTailText = allTailTurns.join("\n\n");
		if (reachedStart && fullTailText.length <= maxChars) return fullTailText;
		if (maxChars < MIN_HEAD_AND_TAIL_CHARS) return fullTailText;

		const headMaxChars = Math.min(
			MAX_HEAD_CHARS,
			Math.floor(maxChars * MAX_HEAD_SHARE),
		);
		const gapSeparator = `\n\n${TRANSCRIPT_MIDDLE_OMITTED_NOTICE}\n\n`;
		const minTailBudget = maxChars - headMaxChars - gapSeparator.length;

		if (reachedStart) {
			const tailPreview = fitTailTurns(allTailTurns, minTailBudget, 1);
			const earlyCandidates: IndexedTurn[] = [];
			for (let i = 0; i < tailPreview.startIndex; i++) {
				const turn = allTailTurns[i] as string;
				if (isUserTurn(turn)) earlyCandidates.push({ index: i, text: turn });
			}
			const chosenHead = selectHeadUserTurns(earlyCandidates, headMaxChars);
			if (chosenHead.length === 0) {
				return fullTailText.length <= maxChars
					? fullTailText
					: fitTailTurns(
							allTailTurns,
							maxChars,
							0,
							`${TRANSCRIPT_TRUNCATION_NOTICE}\n`,
						).text;
			}
			const headText = chosenHead.map((t) => t.text).join("\n\n");
			const lastHeadIdx = (chosenHead.at(-1) as IndexedTurn).index;
			const finalTail = fitTailTurns(
				allTailTurns,
				maxChars - headText.length - gapSeparator.length,
				lastHeadIdx + 1,
			);
			const hasGap =
				chosenHead.some((t, i) => t.index !== i) ||
				finalTail.startIndex > lastHeadIdx + 1;
			return hasGap
				? `${headText}${gapSeparator}${finalTail.text}`
				: `${headText}\n\n${finalTail.text}`;
		}

		const earlyUsers = readHeadUserTurns(
			fd,
			tailCompleteStart,
			headMaxChars,
			parseTurns,
		);
		const chosenHead = selectHeadUserTurns(
			earlyUsers.map((text, index) => ({ index, text })),
			headMaxChars,
		);
		if (chosenHead.length === 0) {
			return fullTailText.length <= maxChars
				? fullTailText
				: fitTailTurns(
						allTailTurns,
						maxChars,
						0,
						`${TRANSCRIPT_TRUNCATION_NOTICE}\n`,
					).text;
		}
		const headText = chosenHead.map((t) => t.text).join("\n\n");
		const finalTail = fitTailTurns(
			allTailTurns,
			maxChars - headText.length - gapSeparator.length,
		);
		return `${headText}${gapSeparator}${finalTail.text}`;
	});
}
