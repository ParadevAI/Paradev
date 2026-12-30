import { expect, mock, test } from "bun:test";
import { workspaceTrpc } from "@superset/workspace-client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { useDiffCommentComposer } from "./useDiffCommentComposer";

function renderComposer(
	onCreateNewAgentSession?: Parameters<
		typeof useDiffCommentComposer
	>[0]["onCreateNewAgentSession"],
) {
	const queryClient = new QueryClient();
	const client = workspaceTrpc.createClient({ links: [] });

	const { result, rerender, unmount } = renderHook(
		() =>
			useDiffCommentComposer({
				workspaceId: "workspace",
				codeViewRef: { current: null },
				getFile: () => ({
					path: "file.ts",
					status: "modified",
					additions: 1,
					deletions: 0,
					source: { kind: "unstaged" },
				}),
				onCreateNewAgentSession,
			}),
		{
			wrapper: ({ children }: { children: ReactNode }) => (
				<workspaceTrpc.Provider client={client} queryClient={queryClient}>
					<QueryClientProvider client={queryClient}>
						{children}
					</QueryClientProvider>
				</workspaceTrpc.Provider>
			),
		},
	);
	const select = (
		range: Parameters<typeof result.current.onLineSelectionEnd>[0],
		itemId = "file",
	) => {
		const context = {
			type: "diff",
			item: { id: itemId },
		} as Parameters<typeof result.current.onLineSelectionEnd>[1];
		act(() => result.current.onLineSelectionEnd(range, context));
	};
	return {
		result,
		rerender,
		select,
		dispose: () => {
			unmount();
			queryClient.clear();
		},
	};
}

test("keeps the draft on repeated selection and clears it when the anchor changes", () => {
	const { result, select, dispose } = renderComposer();
	const range = {
		start: 3,
		end: 4,
		side: "deletions",
		endSide: "additions",
	} as const;
	try {
		select(range);
		act(() =>
			result.current.setComment("Check this condition", "new:test-agent"),
		);
		act(() => result.current.setTargetValue("existing:term-b"));
		const annotation = result.current.composerAnnotationsByItemId;
		select({ ...range });
		expect(result.current.comment).toBe("Check this condition");
		expect(result.current.composerAnnotationsByItemId).toBe(annotation);
		expect(result.current.targetValue).toBe("existing:term-b");

		select({ ...range, endSide: "deletions" });
		expect(result.current.targetValue).toBeUndefined();
		expect(result.current.comment).toBe("");

		act(() => result.current.setComment("Different file", "new:test-agent"));
		select({ ...range, endSide: "deletions" }, "other-file");
		expect(result.current.comment).toBe("");

		act(() =>
			result.current.setComment("Dismiss this draft", "new:test-agent"),
		);
		select(null, "other-file");
		expect(result.current.comment).toBe("");
		expect(result.current.composerAnnotationsByItemId).toBeNull();
	} finally {
		dispose();
	}
});

test("the first edit pins the displayed target until the user picks another", () => {
	const { result, select, dispose } = renderComposer();
	try {
		select({ start: 3, end: 3 });
		act(() => result.current.setComment("For A", "existing:term-a"));
		expect(result.current.targetValue).toBe("existing:term-a");
		act(() => result.current.setComment("For A!", null));
		expect(result.current.targetValue).toBe("existing:term-a");
		act(() => result.current.setTargetValue("existing:term-b"));
		expect(result.current.targetValue).toBe("existing:term-b");

		select({ start: 4, end: 4 });
		act(() => result.current.setComment("Loading", null));
		expect(result.current.targetValue).toBeNull();
	} finally {
		dispose();
	}
});

test("blocks a second submit from the same draft while a send is pending and allows retry", async () => {
	const failed = Promise.withResolvers<null>();
	const retry = Promise.withResolvers<{ terminalId: string }>();
	const onCreateNewAgentSession = mock(
		(): Promise<{ terminalId: string } | null> => retry.promise,
	);
	onCreateNewAgentSession.mockImplementationOnce(() => failed.promise);

	const { result, rerender, select, dispose } = renderComposer(
		onCreateNewAgentSession,
	);
	try {
		select({ start: 3, end: 3 });
		act(() =>
			result.current.setComment("Check this condition", "new:test-agent"),
		);

		const submit = () =>
			result.current.submit({
				comment: result.current.comment,
				target: { kind: "new", configId: "test-agent", placement: "new-tab" },
			});
		let sending: Promise<void> | undefined;
		act(() => {
			sending = submit();
		});
		rerender();
		select({ start: 3, end: 3 });
		act(() => {
			void submit();
		});
		expect(onCreateNewAgentSession).toHaveBeenCalledTimes(1);
		expect(result.current.submitting).toBe(true);

		await act(async () => {
			failed.resolve(null);
			await sending;
		});
		expect(result.current.targetValue).toBe("new:test-agent");
		expect(result.current.submitting).toBe(false);
		expect(result.current.comment).toBe("Check this condition");

		await act(async () => {
			const next = submit();
			retry.resolve({ terminalId: "new-terminal" });
			await next;
		});
		expect(onCreateNewAgentSession).toHaveBeenCalledTimes(2);
		expect(result.current.targetValue).toBeUndefined();
		expect(result.current.comment).toBe("");
		expect(result.current.submitting).toBe(false);
	} finally {
		dispose();
	}
});

test("a late success cannot clear or unlock a new draft on the same lines", async () => {
	const first = Promise.withResolvers<{ terminalId: string }>();
	const second = Promise.withResolvers<null>();
	const launch = mock(
		(): Promise<{ terminalId: string } | null> => second.promise,
	);
	launch.mockImplementationOnce(() => first.promise);
	const { result, select, dispose } = renderComposer(launch);
	const range = { start: 3, end: 3 };
	const submit = () =>
		result.current.submit({
			comment: result.current.comment,
			target: { kind: "new", configId: "test-agent", placement: "new-tab" },
		});
	try {
		select(range);
		act(() => result.current.setComment("First draft", "new:test-agent"));
		let sending: Promise<void> | undefined;
		act(() => {
			sending = submit();
		});
		act(() => result.current.clear());
		select(range);
		expect(result.current.comment).toBe("");
		expect(result.current.submitting).toBe(false);
		act(() => result.current.setComment("Second draft", "new:test-agent"));
		let resending: Promise<void> | undefined;
		act(() => {
			resending = submit();
		});
		await act(async () => {
			first.resolve({ terminalId: "first-terminal" });
			await sending;
		});
		expect(result.current.comment).toBe("Second draft");
		expect(result.current.submitting).toBe(true);
		await act(async () => {
			second.resolve(null);
			await resending;
		});
		expect(result.current.submitting).toBe(false);
	} finally {
		dispose();
	}
});
