import { TRPCClientError } from "@trpc/client";

const RETRIES = 2;

/** A `retry` option: the server's refusal is an answer, so only other failures are tried again. */
export function retryUnlessForbidden(count: number, error: Error): boolean {
	const refused =
		error instanceof TRPCClientError && error.data?.code === "FORBIDDEN";
	return !refused && count < RETRIES;
}
