import {
	type Expand,
	type RegisteredRouter,
	type ResolveRoute,
	type UseMatchRouteOptions,
	useRouter,
	useRouterState,
} from "@tanstack/react-router";
import { useMemo } from "react";

type MatchRoute = <
	const TFrom extends string = string,
	const TTo extends string | undefined = undefined,
	const TMaskFrom extends string = TFrom,
	const TMaskTo extends string = "",
>(
	opts: UseMatchRouteOptions<
		RegisteredRouter,
		TFrom,
		TTo,
		TMaskFrom,
		TMaskTo
	> & { pending?: never },
) =>
	| false
	| Expand<ResolveRoute<RegisteredRouter, TFrom, TTo>["types"]["allParams"]>;

/**
 * The router's `useMatchRoute` re-renders its caller on every step of a
 * navigation, and returns one stable function, so React Compiler caches
 * `matchRoute(...)` results and never recomputes them. This one re-renders
 * and returns a new function only when the location that `matchRoute` reads
 * changes: once per navigation. It does not track the pending location, so
 * `pending` is not accepted.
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
			(({ caseSensitive, fuzzy, includeSearch, ...location }) =>
				router.matchRoute(location as Parameters<typeof router.matchRoute>[0], {
					caseSensitive,
					fuzzy,
					includeSearch,
				})) as MatchRoute,
		[router, matchedHref],
	);
}
