import type { QueryAnswer } from "@/lib/query";

/** What a place's project list may say. An offline machine is not asked. */
export function targetsAnswer({
	placesKnown,
	presencePending,
	place,
	list,
}: {
	placesKnown: boolean;
	presencePending: boolean;
	place: { isOnline: boolean } | null;
	list: { isPending: boolean; isLoadingError: boolean };
}): QueryAnswer {
	if (!placesKnown) return "loading";
	if (!place?.isOnline) return presencePending ? "loading" : "answered";
	if (list.isPending) return "loading";
	return list.isLoadingError ? "failed" : "answered";
}
