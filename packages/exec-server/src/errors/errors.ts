export type ExecErrorCode =
	| "BAD_REQUEST"
	| "UNAUTHORIZED"
	| "FORBIDDEN"
	| "NOT_FOUND"
	| "METHOD_NOT_FOUND"
	| "PAYLOAD_TOO_LARGE"
	| "PRECONDITION_FAILED"
	| "INTERNAL";

export class ExecError extends Error {
	constructor(
		readonly code: ExecErrorCode,
		message: string,
	) {
		super(message);
		this.name = "ExecError";
	}
}
