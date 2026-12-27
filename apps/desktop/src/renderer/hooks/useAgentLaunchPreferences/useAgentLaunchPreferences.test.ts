import { afterEach, beforeEach, expect, test } from "bun:test";
import { useAgentLaunchPreferences } from "./useAgentLaunchPreferences";

const { act, cleanup, renderHook } = await import("@testing-library/react");
const options = {
	agentStorageKey: "test-agent",
	defaultAgent: "claude",
	fallbackAgent: "claude",
	validAgents: ["none", "claude", "cursor"],
	agentsReady: true,
};
beforeEach(() => window.localStorage.clear());
afterEach(cleanup);
test("remembers the explicitly selected agent across creations", () => {
	const first = renderHook(() => useAgentLaunchPreferences(options));
	act(() => first.result.current.setSelectedAgent("cursor"));
	first.unmount();
	const next = renderHook(() => useAgentLaunchPreferences(options));
	expect(next.result.current.selectedAgent).toBe("cursor");
});

test("temporary unavailability does not erase the preference and it recovers", () => {
	window.localStorage.setItem(options.agentStorageKey, "cursor");
	const { result, rerender } = renderHook(useAgentLaunchPreferences, {
		initialProps: options,
	});
	rerender({ ...options, validAgents: ["claude", "none"] });
	expect(result.current.selectedAgent).toBe("claude");
	expect(window.localStorage.getItem(options.agentStorageKey)).toBe("cursor");
	rerender(options);
	expect(result.current.selectedAgent).toBe("cursor");
});

test("asynchronous first-agent defaults are not saved as user choices", () => {
	const { result, rerender } = renderHook(useAgentLaunchPreferences, {
		initialProps: { ...options, defaultAgent: "none", agentsReady: false },
	});
	rerender(options);
	expect(result.current.selectedAgent).toBe("claude");
	expect(window.localStorage.getItem(options.agentStorageKey)).toBeNull();
	act(() => result.current.setSelectedAgent("none"));
	rerender({ ...options, defaultAgent: "cursor" });
	expect(result.current.selectedAgent).toBe("none");
});

test("ignores empty native-select events during host option changes", () => {
	window.localStorage.setItem(options.agentStorageKey, "cursor");
	const { result, rerender } = renderHook(useAgentLaunchPreferences, {
		initialProps: options,
	});
	rerender({ ...options, validAgents: ["claude", "none"] });
	act(() => result.current.setSelectedAgent(""));
	expect(window.localStorage.getItem(options.agentStorageKey)).toBe("cursor");
	rerender(options);
	expect(result.current.selectedAgent).toBe("cursor");
});
