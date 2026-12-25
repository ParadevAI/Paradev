import { TRPCError } from "@trpc/server";

/** A 2xx with `ok: false` is the hub reporting that simctl or the emulator
 * refused; any other non-2xx means the hub itself failed. */
export function hubResponseError(
	status: number,
	result: { ok?: boolean; error?: string },
): TRPCError | null {
	const answered = status >= 200 && status < 300;
	if (answered && result.ok !== false) return null;
	return new TRPCError({
		code: answered ? "PRECONDITION_FAILED" : "INTERNAL_SERVER_ERROR",
		message: result.error ?? `Device hub answered ${status}`,
	});
}
