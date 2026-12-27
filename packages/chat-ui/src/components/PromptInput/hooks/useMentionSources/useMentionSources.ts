import { useLingui } from "@lingui/react/macro";
import { useEffect, useMemo, useState } from "react";
import type {
	ComposerMentionEntry,
	ComposerMentionProvider,
} from "../../types";

export type MentionSection = {
	providerId: string;
	title: string;
	entries: ComposerMentionEntry[];
	emptyState?: string;
	loadingState?: string;
	error?: string;
	isLoading: boolean;
};

export type MentionFailure = { providerId: string; name: string };

export function matchesQuery(
	entry: ComposerMentionEntry,
	query: string,
): boolean {
	if (!query) return true;
	const lowered = query.toLowerCase();
	if (entry.label.toLowerCase().includes(lowered)) return true;
	return (entry.keywords ?? []).some((keyword) =>
		keyword.toLowerCase().includes(lowered),
	);
}

export function useMentionSources(
	providers: ComposerMentionProvider[],
	menuOpen: boolean,
	query: string,
): { sections: MentionSection[]; failedProviders: MentionFailure[] } {
	const [staticEntries, setStaticEntries] = useState<
		Record<string, ComposerMentionEntry[]>
	>({});
	const [searchEntries, setSearchEntries] = useState<
		Record<string, ComposerMentionEntry[]>
	>({});
	const { t } = useLingui();
	const [searchPending, setSearchPending] = useState<Record<string, boolean>>(
		{},
	);
	const [searchFailed, setSearchFailed] = useState<Record<string, boolean>>({});

	// Load static sources at mount, each time the menu opens, and whenever the
	// providers change while it is open; cached entries stay visible while
	// fresh ones load.
	// biome-ignore lint/correctness/useExhaustiveDependencies: staticEntries gates the initial mount load only
	useEffect(() => {
		if (!menuOpen && Object.keys(staticEntries).length > 0) return;
		const controller = new AbortController();
		for (const provider of providers) {
			if (provider.source.kind !== "static") continue;
			Promise.resolve(provider.source.load(controller.signal))
				.then((entries) => {
					if (controller.signal.aborted) return;
					setStaticEntries((previous) => ({
						...previous,
						[provider.id]: entries,
					}));
				})
				.catch(() => {});
		}
		return () => controller.abort();
	}, [menuOpen, providers]);

	useEffect(() => {
		if (!menuOpen) return;
		const controller = new AbortController();
		for (const provider of providers) {
			if (provider.source.kind !== "search") continue;
			setSearchPending((previous) => ({ ...previous, [provider.id]: true }));
			provider.source
				.search(query, controller.signal)
				.then((entries) => {
					if (controller.signal.aborted) return;
					setSearchEntries((previous) => ({
						...previous,
						[provider.id]: entries,
					}));
					setSearchFailed((previous) => ({
						...previous,
						[provider.id]: false,
					}));
					setSearchPending((previous) => ({
						...previous,
						[provider.id]: false,
					}));
				})
				.catch(() => {
					if (controller.signal.aborted) return;
					setSearchEntries((previous) => ({
						...previous,
						[provider.id]: [],
					}));
					setSearchFailed((previous) => ({
						...previous,
						[provider.id]: true,
					}));
					setSearchPending((previous) => ({
						...previous,
						[provider.id]: false,
					}));
				});
		}
		return () => controller.abort();
	}, [menuOpen, query, providers]);

	const sections = useMemo(() => {
		const sections: MentionSection[] = [];
		const sorted = [...providers].sort((a, b) => a.priority - b.priority);
		for (const provider of sorted) {
			if (provider.source.kind === "static") {
				const entries = (staticEntries[provider.id] ?? []).filter((entry) =>
					matchesQuery(entry, query),
				);
				if (entries.length > 0) {
					sections.push({
						providerId: provider.id,
						title: provider.title,
						entries,
						isLoading: false,
					});
				}
			} else {
				const entries = searchEntries[provider.id] ?? [];
				const isLoading = searchPending[provider.id] === true;
				const failed = searchFailed[provider.id] === true;
				if (entries.length > 0 || query === "" || isLoading) {
					sections.push({
						providerId: provider.id,
						title: provider.title,
						entries,
						emptyState: query === "" ? provider.source.emptyState : undefined,
						loadingState: provider.source.loadingState,
						error: failed ? t({ message: "Search failed" }) : undefined,
						isLoading,
					});
				}
			}
		}
		return sections;
	}, [
		providers,
		staticEntries,
		searchEntries,
		searchPending,
		searchFailed,
		query,
		t,
	]);

	const failedProviders = useMemo(
		() =>
			[...providers]
				.sort((a, b) => a.priority - b.priority)
				.filter((provider) => searchFailed[provider.id] === true)
				.map((provider) => ({ providerId: provider.id, name: provider.title })),
		[providers, searchFailed],
	);

	return { sections, failedProviders };
}
