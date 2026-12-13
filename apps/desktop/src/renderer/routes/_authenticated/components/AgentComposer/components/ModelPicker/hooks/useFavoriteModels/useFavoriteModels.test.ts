import { afterEach, beforeEach, expect, test } from "bun:test";
import { AGENT_DEFAULT_OPTION_ID } from "@superset/shared/agent-models";

const { act, cleanup, renderHook } = await import("@testing-library/react");
const { toggleFavorite, useFavoriteModels } = await import(
	"./useFavoriteModels"
);

const STORAGE_KEY = "chatFavoriteModels";

const model = (id: string, presetId = "claude") => ({
	presetId,
	id,
	label: id,
});

const defaultFavorite = {
	presetId: "codex",
	id: AGENT_DEFAULT_OPTION_ID,
	label: "Default",
};

beforeEach(() => window.localStorage.removeItem(STORAGE_KEY));
afterEach(cleanup);

test("toggling adds, removes per agent, and keeps only the newest 24", () => {
	expect(toggleFavorite([model("a")], model("b"))).toEqual([
		model("a"),
		model("b"),
	]);
	expect(toggleFavorite([model("a"), model("a", "codex")], model("a"))).toEqual(
		[model("a", "codex")],
	);
	const full = Array.from({ length: 24 }, (_, index) => model(`m${index}`));
	const next = toggleFavorite(full, model("new"));
	expect(next).toHaveLength(24);
	expect(next[0]).toEqual(model("m1"));
	expect(next.at(-1)).toEqual(model("new"));
});

test("a Default favorite written to storage shows and toggles off", () => {
	window.localStorage.setItem(STORAGE_KEY, JSON.stringify([defaultFavorite]));
	const hook = renderHook(() => useFavoriteModels());

	expect(hook.result.current.favorites).toEqual([defaultFavorite]);

	act(() => hook.result.current.toggle(defaultFavorite));

	expect(hook.result.current.favorites).toEqual([]);
	expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
});

test("a Default row toggles on and persists", () => {
	const hook = renderHook(() => useFavoriteModels());

	act(() => hook.result.current.toggle(defaultFavorite));
	act(() => hook.result.current.toggle(model("opus")));

	expect(hook.result.current.favorites).toEqual([
		defaultFavorite,
		model("opus"),
	]);
	expect(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "[]")).toEqual([
		defaultFavorite,
		model("opus"),
	]);
});

test("a stored `default` alias reads back once as the Default row", () => {
	window.localStorage.setItem(
		STORAGE_KEY,
		JSON.stringify([
			{ ...defaultFavorite, id: "default" },
			{ ...defaultFavorite, id: "default" },
		]),
	);
	const hook = renderHook(() => useFavoriteModels());

	expect(hook.result.current.favorites).toEqual([defaultFavorite]);
});

test("the runtime's default alias stores as the Default row", () => {
	expect(toggleFavorite([], { ...defaultFavorite, id: "default" })).toEqual([
		defaultFavorite,
	]);
});
