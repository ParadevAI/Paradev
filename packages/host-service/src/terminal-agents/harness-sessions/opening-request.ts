import { readHeadTurnsUntil } from "./file-head";
import { readTurnsFromTail } from "./tail";

/**
 * Cap on how far from the start of a session file to scan for the first user
 * turn. Widens from 64 KB so common sessions stop early while large initial
 * metadata or pasted attachments still fit.
 */
const OPENING_REQUEST_HEAD_BYTES = 8 * 1024 * 1024;
const OPENING_REQUEST_MAX_CHARS = 6_000;
const OPENING_REQUEST_MAX_SHARE = 0.2;
const OPENING_REQUEST_CUT = "\n[rest of the first request omitted]";
const USER_TURN_PREFIX = "User: ";

export const OMITTED_MIDDLE_NOTICE = "[middle of session omitted]";

/**
 * The session's turns within `maxChars`, keeping the user's opening request
 * ahead of the newest turns when the session exceeds the budget.
 */
export function readTurnsWithOpeningRequest(
	path: string,
	maxChars: number,
	parseTurns: (raw: string) => string[],
): string | null {
	const tail = readTurnsFromTail(path, maxChars, parseTurns);
	if (!tail) return null;
	if (tail.startByte === 0 && tail.text.length <= maxChars) return tail.text;

	const headBudget = Math.min(
		OPENING_REQUEST_MAX_CHARS,
		Math.floor(maxChars * OPENING_REQUEST_MAX_SHARE),
	);
	if (headBudget <= OPENING_REQUEST_CUT.length) return tail.text;

	const { turns: headTurns, matched: opening } = readHeadTurnsUntil(
		path,
		OPENING_REQUEST_HEAD_BYTES,
		parseTurns,
		(turn) => turn.startsWith(USER_TURN_PREFIX),
	);
	if (!opening) return tail.text;

	const head = capFromStart(opening.turn, headBudget);
	const tailBudget = maxChars - head.length - 2;
	if (tailBudget <= OMITTED_MIDDLE_NOTICE.length + 1) return tail.text;

	let afterOpening = tail.text;
	let middleSkipped = tail.startByte > opening.endByte;
	if (tail.startByte <= opening.startByte) {
		const overlappingPrefix = headTurns
			.filter((entry) => entry.startByte >= tail.startByte)
			.map((entry) => entry.turn)
			.join("\n\n");
		if (tail.text === overlappingPrefix) {
			return capFromStart(opening.turn, maxChars);
		}
		if (tail.text.startsWith(`${overlappingPrefix}\n\n`)) {
			afterOpening = tail.text.slice(overlappingPrefix.length + 2);
			middleSkipped = false;
		}
	}

	if (!middleSkipped && afterOpening.length <= tailBudget) {
		return `${head}\n\n${afterOpening}`;
	}
	return `${head}\n\n${markedTail(afterOpening, tailBudget)}`;
}

function markedTail(text: string, budget: number): string {
	const innerBudget = budget - OMITTED_MIDDLE_NOTICE.length - 1;
	if (text.length <= innerBudget) {
		return `${OMITTED_MIDDLE_NOTICE}\n${text}`;
	}
	const slice = text.slice(-innerBudget);
	const firstBreak = slice.indexOf("\n");
	let whole =
		firstBreak >= 0 && firstBreak < slice.length - 1
			? slice.slice(firstBreak + 1)
			: slice;
	if (firstBreak < 0 || firstBreak === slice.length - 1) {
		const first = whole.charCodeAt(0);
		if (first >= 0xdc00 && first <= 0xdfff) whole = whole.slice(1);
	}
	return `${OMITTED_MIDDLE_NOTICE}\n${whole}`;
}

function capFromStart(turn: string, maxChars: number): string {
	if (turn.length <= maxChars) return turn;
	let kept = turn.slice(0, maxChars - OPENING_REQUEST_CUT.length);
	const last = kept.charCodeAt(kept.length - 1);
	// Never end on half of a surrogate pair.
	if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
	return `${kept}${OPENING_REQUEST_CUT}`;
}
