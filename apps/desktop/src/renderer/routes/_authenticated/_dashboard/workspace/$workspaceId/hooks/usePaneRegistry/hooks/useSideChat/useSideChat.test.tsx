import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { toast } from "@superset/ui/sonner";
import { WorkspaceClientContext } from "@superset/workspace-client";
import { cleanup, renderHook } from "@testing-library/react";
import type { ContextType } from "react";
import { useSideChat } from "./useSideChat";

const realFetch = globalThis.fetch;
const client = {
	hostUrl: "https://host.example",
	getWsToken: () => null,
} as ContextType<typeof WorkspaceClientContext>;
const outline = {
	ok: true,
	outline: {
		session: {
			status: "idle",
			modeId: "plan",
			availableModes: [{ id: "plan", name: "Plan" }],
		},
		turns: [],
		items: [],
		cursor: null,
	},
};
let errorToast: ReturnType<typeof spyOn<typeof toast, "error">>;

beforeEach(() => {
	errorToast = spyOn(toast, "error").mockReturnValue("");
	spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
	cleanup();
	globalThis.fetch = realFetch;
	errorToast.mockRestore();
	(console.error as unknown as typeof errorToast).mockRestore();
});

async function openSideChat(forked: object | null, paneIsOpen: boolean) {
	const calls: string[] = [];
	const answers: Record<string, unknown> = {
		getOutline: outline,
		getItems: { ok: false },
		forkSession: forked,
	};
	globalThis.fetch = (async (input: RequestInfo | URL) => {
		const names = new URL(String(input)).pathname.split("/").at(-1) ?? "";
		return Response.json(
			names.split(",").map((path) => {
				const name = path.split(".").at(-1) ?? "";
				calls.push(name);
				return { result: { data: answers[name] ?? null } };
			}),
		);
	}) as typeof fetch;
	const { result } = renderHook(() => useSideChat("workspace-1"), {
		wrapper: ({ children }) => (
			<WorkspaceClientContext.Provider value={client}>
				{children}
			</WorkspaceClientContext.Provider>
		),
	});
	let placed = 0;
	const opened = await result.current(
		{
			id: "main",
			kind: "chat-v3",
			data: { terminalId: "t", sessionId: "main" },
		},
		"",
		() => {
			placed += 1;
			return paneIsOpen;
		},
	);
	await Bun.sleep(5);
	return { opened, placed, closed: calls.includes("closeSession") };
}

test("a fork that fails opens no pane and says so", async () => {
	expect(await openSideChat(null, true)).toEqual({
		opened: false,
		placed: 0,
		closed: false,
	});
	expect(errorToast).toHaveBeenCalledTimes(1);
});

test("the copy is closed when its pane is gone", async () => {
	const copy = { sessionId: "copy" };
	expect(await openSideChat(copy, false)).toEqual({
		opened: false,
		placed: 1,
		closed: true,
	});
	expect(await openSideChat(copy, true)).toEqual({
		opened: true,
		placed: 1,
		closed: false,
	});
});
