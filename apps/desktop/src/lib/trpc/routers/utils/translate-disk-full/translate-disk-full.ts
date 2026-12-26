import { TRPCError } from "@trpc/server";

// A full disk is the user's environment, not a bug.
export async function translateDiskFull<Result>(
	operation: () => Promise<Result>,
): Promise<Result> {
	try {
		return await operation();
	} catch (error) {
		if ((error as NodeJS.ErrnoException | null)?.code === "ENOSPC") {
			throw new TRPCError({
				code: "PRECONDITION_FAILED",
				message: error instanceof Error ? error.message : String(error),
			});
		}
		throw error;
	}
}
