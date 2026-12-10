import { TRPCClientError } from "@trpc/client";

export async function loadLinearConnection<T>(
	query: () => Promise<T | null>,
): Promise<{ connection: T | null; hasConflict: boolean }> {
	try {
		return { connection: await query(), hasConflict: false };
	} catch (error) {
		if (error instanceof TRPCClientError && error.data?.code === "CONFLICT") {
			return { connection: null, hasConflict: true };
		}
		throw error;
	}
}
