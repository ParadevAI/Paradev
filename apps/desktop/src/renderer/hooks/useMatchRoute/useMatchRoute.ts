import {
	useRouter,
	type useMatchRoute as useRouterMatchRoute,
	useRouterState,
} from "@tanstack/react-router";
import { useMemo } from "react";

type MatchRoute = ReturnType<typeof useRouterMatchRoute>;

/**
 * The router's `useMatchRoute` re-renders its caller on every step of a
 * navigation, and returns one stable function, so React Compiler caches
 * `matchRoute(...)` results and never recomputes them. This one re-renders
 * and returns a new function only when the location that `matchRoute` reads
 * changes: once per navigation.
 */
export function useMatchRoute(): MatchRoute {
	"use no memo";
	const router = useRouter();
	const matchedHref = useRouterState({
		select: (state) =>
			(state.isLoading
				? (state.resolvedLocation ?? state.location)
				: state.location
			).href,
	});
	// biome-ignore lint/correctness/useExhaustiveDependencies: matchedHref changes the function identity on navigation
	return useMemo(
		() =>
			(({ pending, caseSensitive, fuzzy, includeSearch, ...location }) =>
				router.matchRoute(location as Parameters<typeof router.matchRoute>[0], {
					pending,
					caseSensitive,
					fuzzy,
					includeSearch,
				})) as MatchRoute,
		[router, matchedHref],
	);
}
