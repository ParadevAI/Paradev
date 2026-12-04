import { useQuery } from "@tanstack/react-query";
import { useDebouncedValue } from "renderer/hooks/useDebouncedValue";
import type { QuickOpenProvider } from "../../../QuickOpen/quickOpenStore";

// Every keystroke starts a ripgrep process, so a fast typist gets one search
// instead of one per letter.
const SEARCH_DEBOUNCE_MS = 150;

/**
 * Content matches for the query, through the open workspace page's search: the
 * palette mounts above the workspace client provider, so it cannot query the
 * host itself.
 */
export function useContentSearch(
	provider: Pick<
		QuickOpenProvider,
		"workspaceId" | "searchContent" | "canSearch"
	> | null,
	query: string,
) {
	const trimmedQuery = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
	const workspaceId = provider?.workspaceId ?? "";
	const canSearch = provider?.canSearch === true && trimmedQuery.length > 0;

	const { data, isFetching } = useQuery({
		queryKey: ["workspace-content-search", workspaceId, trimmedQuery],
		queryFn: () => {
			if (!provider) throw new Error("no workspace page to search");
			return provider.searchContent(trimmedQuery);
		},
		enabled: canSearch,
		placeholderData: (previous, previousQuery) =>
			previousQuery?.queryKey[1] === workspaceId ? (previous ?? []) : [],
	});

	// placeholderData carries the last matches over to a query that will not run.
	return { matches: canSearch ? (data ?? []) : [], isFetching };
}
