import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import type { ComposerMentionProvider } from "../../types";

const alreadyRegistered = GlobalRegistrator.isRegistered;
if (!alreadyRegistered) GlobalRegistrator.register();
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { useMentionSources } = await import("./useMentionSources");

afterEach(cleanup);
afterAll(() => {
	if (!alreadyRegistered) GlobalRegistrator.unregister();
});

const providers: ComposerMentionProvider[] = [
	{
		id: "linear-issues",
		title: "Linear issues",
		priority: 1,
		source: {
			kind: "search",
			emptyState: "No matching issues",
			search: async () => {
				throw new Error("Linear is not connected");
			},
		},
	},
];

test("a failed search shows its error while the query is empty", async () => {
	const { result } = renderHook(
		() => useMentionSources(providers, true, "").sections,
	);
	await act(async () => {});
	expect(result.current).toHaveLength(1);
	expect(result.current[0]?.error).toBe("Search failed");
	expect(result.current[0]?.entries).toEqual([]);
});

test("a failed search for a typed query shows no section but is still reported", async () => {
	let fail = false;
	const flaky: ComposerMentionProvider[] = [
		{
			id: "linear-issues",
			title: "Linear issues",
			priority: 1,
			source: {
				kind: "search",
				emptyState: "No matching issues",
				search: async () => {
					if (fail) throw new Error("Linear is not connected");
					return [];
				},
			},
		},
	];
	const { result, rerender } = renderHook(
		({ query }) => useMentionSources(flaky, true, query),
		{ initialProps: { query: "" } },
	);
	await act(async () => {});
	expect(result.current.failedProviders).toEqual([]);

	fail = true;
	rerender({ query: "eng" });
	await act(async () => {});
	expect(result.current.sections).toEqual([]);
	expect(result.current.failedProviders).toEqual([
		{ providerId: "linear-issues", name: "Linear issues" },
	]);

	fail = false;
	rerender({ query: "en" });
	await act(async () => {});
	expect(result.current.failedProviders).toEqual([]);
});

test("a search with no results shows no section and no error", async () => {
	const empty: ComposerMentionProvider[] = [
		{
			id: "linear-issues",
			title: "Linear issues",
			priority: 1,
			source: {
				kind: "search",
				emptyState: "No matching issues",
				search: async () => [],
			},
		},
	];
	const { result } = renderHook(
		() => useMentionSources(empty, true, "eng").sections,
	);
	await act(async () => {});
	expect(result.current).toEqual([]);
});
