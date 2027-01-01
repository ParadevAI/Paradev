import { afterAll, afterEach, expect, test } from "bun:test";
import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import { createElement, type ReactNode } from "react";
import { queryAnswer } from "@/lib/query";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import { sendReadiness } from "../../utils/sendReadiness";

registerDom();
afterAll(unregisterDom);
const { act, cleanup, renderHook, waitFor } = await import(
	"@testing-library/react"
);
const { useHeldSend } = await import("./useHeldSend");
afterEach(cleanup);

/** Home's composer over a project list that answers with `answers`, one per request. */
function composer(answers: (() => Promise<string[]>)[]) {
	const sent: string[] = [];
	const client = new QueryClient();
	const view = renderHook(
		() => {
			const projects = useQuery({
				queryKey: ["projects"],
				queryFn: () => answers.shift()?.() ?? Promise.reject(new Error("none")),
				retry: false,
				refetchOnWindowFocus: false,
			});
			const readiness = sendReadiness({
				hasTarget: projects.data !== undefined,
				targets: queryAnswer([projects]),
				environments: null,
			});
			const held = useHeldSend<string>({
				readiness,
				retry: projects.refetch,
				send: async (message) => {
					sent.push(`${message}: ${readiness}`);
				},
			});
			return { ...held, readiness };
		},
		{
			wrapper: ({ children }: { children: ReactNode }) =>
				createElement(QueryClientProvider, { client }, children),
		},
	);
	const submit = (message: string) =>
		act(async () => void view.result.current.submit(message));
	return { sent, submit, view };
}

const refused = () => Promise.reject(new Error("no connection"));

/** As in the app: React renders in a task after the tap's own. `act` renders at once, which hides what a render can miss. */
async function withoutAct(run: () => Promise<void>) {
	const scope = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
	const previous = scope.IS_REACT_ACT_ENVIRONMENT;
	scope.IS_REACT_ACT_ENVIRONMENT = false;
	try {
		await run();
	} finally {
		scope.IS_REACT_ACT_ENVIRONMENT = previous;
	}
}

test("a list that fails again at once releases the message, and Send works again", async () => {
	const { sent, view } = composer([refused, refused, refused]);
	await waitFor(() =>
		expect(view.result.current.readiness).toBe("projectsFailed"),
	);
	await withoutAct(async () => {
		for (const message of ["first", "second"]) {
			void view.result.current.submit(message);
			await waitFor(() =>
				expect(sent.at(-1)).toBe(`${message}: projectsFailed`),
			);
			await waitFor(() => expect(view.result.current.isHolding).toBe(false));
		}
	});
	expect(sent).toHaveLength(2);
});

test("a message held for a retry is sent once, when the list has loaded", async () => {
	const list = Promise.withResolvers<string[]>();
	const { sent, submit, view } = composer([refused, () => list.promise]);
	await waitFor(() =>
		expect(view.result.current.readiness).toBe("projectsFailed"),
	);
	await submit("first");
	await submit("second tap");
	expect(sent).toEqual([]);
	expect(view.result.current.isHolding).toBe(true);
	await act(async () => list.resolve(["demo-app"]));
	await waitFor(() => expect(view.result.current.isHolding).toBe(false));
	expect(sent).toEqual(["first: ready"]);
});

test("a message sent while the list loads waits for it", async () => {
	const list = Promise.withResolvers<string[]>();
	const { sent, submit, view } = composer([() => list.promise]);
	await submit("first");
	expect(view.result.current.isHolding).toBe(true);
	await act(async () => list.resolve(["demo-app"]));
	await waitFor(() => expect(sent).toEqual(["first: ready"]));
});
