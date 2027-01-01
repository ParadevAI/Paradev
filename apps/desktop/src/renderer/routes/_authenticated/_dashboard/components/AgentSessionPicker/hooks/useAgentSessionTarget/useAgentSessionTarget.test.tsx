import { afterEach, expect, test } from "bun:test";
import type { HostAgentConfig } from "@superset/host-service/settings";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { TerminalAgentBinding } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useAgentSessionTarget } from "./useAgentSessionTarget";

afterEach(() => {
	cleanup();
	window.localStorage.clear();
});

test("the selected chat keeps its own session identity", () => {
	const sessions = [
		{ terminalId: "term-a", chatSessionId: "chat-a" },
		{ terminalId: "term-b", chatSessionId: "chat-b" },
	] as TerminalAgentBinding[];
	const { result } = renderHook(() =>
		useAgentSessionTarget({ sessions, configs: [] }),
	);
	act(() => result.current.onValueChange("existing:term-b"));
	expect(result.current.resolved).toEqual({
		kind: "existing",
		terminalId: "term-b",
		chatSessionId: "chat-b",
	});
});

test("the currently open chat takes priority over an old selection", () => {
	window.localStorage.setItem("lastSelectedDiffCommentTerminalId", "term-a");
	const sessions = [
		{ terminalId: "term-a", chatSessionId: "chat-a" },
		{ terminalId: "term-b", chatSessionId: "chat-b" },
	] as TerminalAgentBinding[];
	const { result } = renderHook(() =>
		useAgentSessionTarget({
			sessions,
			configs: [],
			preferredTerminalId: "term-b",
		}),
	);
	expect(result.current.resolved).toEqual({
		kind: "existing",
		terminalId: "term-b",
		chatSessionId: "chat-b",
	});
	act(() => result.current.onValueChange("existing:term-a"));
	expect(
		result.current.resolved?.kind === "existing" &&
			result.current.resolved.chatSessionId,
	).toBe("chat-a");
});

test("falls back to the usual default when the open chat is not a live session", () => {
	const sessions = [
		{ terminalId: "term-a", chatSessionId: "chat-a" },
	] as TerminalAgentBinding[];
	const { result } = renderHook(() =>
		useAgentSessionTarget({
			sessions,
			configs: [],
			preferredTerminalId: "term-b",
		}),
	);
	expect(result.current.resolved).toEqual({
		kind: "existing",
		terminalId: "term-a",
		chatSessionId: "chat-a",
	});
});

test("a remounted draft keeps the selected terminal over the preferred chat", () => {
	const sessions = [
		{ terminalId: "term-a", chatSessionId: "chat-a" },
		{ terminalId: "term-b", chatSessionId: "chat-b" },
	] as TerminalAgentBinding[];
	let value: string | undefined;
	const mount = () =>
		renderHook(() =>
			useAgentSessionTarget({
				sessions,
				configs: [],
				preferredTerminalId: "term-a",
				draftSelection: {
					value,
					onChange: (next) => {
						value = next;
					},
				},
			}),
		);
	const first = mount();
	expect(first.result.current.value).toBe("existing:term-a");
	act(() => first.result.current.onValueChange("existing:term-b"));
	first.unmount();
	expect(mount().result.current.resolved).toEqual({
		kind: "existing",
		terminalId: "term-b",
		chatSessionId: "chat-b",
	});
});

test("a draft's new-agent choice waits for its config and never redirects to a live terminal", () => {
	const sessions = [{ terminalId: "term-a" }] as TerminalAgentBinding[];
	const config = { id: "config-b" } as HostAgentConfig;
	const { result, rerender } = renderHook(
		(configs: HostAgentConfig[]) =>
			useAgentSessionTarget({
				sessions,
				configs,
				draftSelection: { value: "new:config-b", onChange: () => {} },
			}),
		{ initialProps: [] as HostAgentConfig[] },
	);
	expect(result.current.resolved).toBeNull();
	rerender([config]);
	expect(result.current.resolved).toMatchObject({
		kind: "new",
		configId: "config-b",
	});
	rerender([{ id: "other" } as HostAgentConfig]);
	expect(result.current.value).toBeNull();
	expect(result.current.resolved).toBeNull();
});

test("a pinned draft ignores activity changes and blocks fallback if the terminal disappears", () => {
	const sessions = [
		{ terminalId: "term-a" },
		{ terminalId: "term-b" },
	] as TerminalAgentBinding[];
	const { result, rerender } = renderHook(
		(live: TerminalAgentBinding[]) => ({
			draft: useAgentSessionTarget({
				sessions: live,
				configs: [],
				draftSelection: { value: "existing:term-a", onChange: () => {} },
			}),
			other: useAgentSessionTarget({ sessions: live, configs: [] }),
		}),
		{ initialProps: sessions },
	);
	rerender([...sessions].reverse());
	expect(result.current.draft.value).toBe("existing:term-a");
	expect(result.current.other.value).toBe("existing:term-b");
	act(() => result.current.other.onValueChange("existing:term-a"));
	rerender(sessions.slice(1));
	expect(result.current.draft.resolved).toBeNull();
	expect(result.current.other.value).toBe("existing:term-b");
});

test("a draft started without a target requires a pick even when sessions load", () => {
	const { result, rerender } = renderHook(
		(sessions: TerminalAgentBinding[]) =>
			useAgentSessionTarget({
				sessions,
				configs: [],
				draftSelection: { value: null, onChange: () => {} },
			}),
		{ initialProps: [] as TerminalAgentBinding[] },
	);
	expect(result.current.resolved).toBeNull();
	rerender([{ terminalId: "term-a" } as TerminalAgentBinding]);
	expect(result.current.value).toBeNull();
	expect(result.current.resolved).toBeNull();
});
