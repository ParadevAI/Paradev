import { visibleLine } from "@superset/shared/chat-session-text";

export type RequestErrorCode =
	| "request_answered"
	| "request_stale"
	| "request_unknown"
	| "request_ambiguous"
	| "no_pending_request"
	| "answer_invalid"
	| "answer_not_taken";

export class RequestError extends Error {
	constructor(
		readonly code: RequestErrorCode,
		message: string,
		readonly requestId?: string,
	) {
		super(visibleLine(message));
		this.name = "RequestError";
	}
}
