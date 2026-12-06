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
	const { result } = renderHook(() => useMentionSources(providers, true, ""));
	await act(async () => {});
	expect(result.current).toHaveLength(1);
	expect(result.current[0]?.error).toBe("Search failed");
	expect(result.current[0]?.entries).toEqual([]);
});

test("a failed search shows no section once a query is typed", async () => {
	const { result } = renderHook(() =>
		useMentionSources(providers, true, "eng"),
	);
	await act(async () => {});
	expect(result.current).toEqual([]);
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
	const { result } = renderHook(() => useMentionSources(empty, true, "eng"));
	await act(async () => {});
	expect(result.current).toEqual([]);
});
