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
		super(message);
		this.name = "RequestError";
	}
}
