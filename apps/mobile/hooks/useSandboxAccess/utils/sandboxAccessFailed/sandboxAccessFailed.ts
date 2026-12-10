import { neverLoaded } from "@/lib/query";

/** React Query clears `isError` on each retry, so a never-addressed box counts as failed until an address succeeds. */
export function sandboxAccessFailed(
	address: { data: unknown; errorUpdateCount: number },
	refused: boolean,
): boolean {
	return neverLoaded(address) || refused;
}
