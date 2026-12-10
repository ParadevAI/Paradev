import { neverLoaded } from "@/lib/query";

/** React Query clears `isError` on each retry, so a box never addressed or woken counts as failed until one succeeds. */
export function sandboxAccessFailed(
	address: { data: unknown; errorUpdateCount: number },
	wake: { data: unknown; errorUpdateCount: number },
	refused: boolean,
): boolean {
	return neverLoaded(address) || neverLoaded(wake) || refused;
}
