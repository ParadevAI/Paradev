import { afterAll, afterEach, expect, mock, test } from "bun:test";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";
import type { RunningTask } from "../../../../utils/runningTasks";

registerDom();
afterAll(unregisterDom);
const { cleanup, renderHook } = await import("@testing-library/react");
const { useStopTask } = await import("./useStopTask");
afterEach(cleanup);

const task: RunningTask = {
	id: "t1",
	kind: "process",
	name: "bun run dev",
	startedAtMs: 1,
	canStop: true,
	nested: 0,
};

function render(stop: () => Promise<boolean>) {
	const onFail = mock((_cause?: unknown) => {});
	const view = renderHook(
		(props: { tasks: RunningTask[] }) =>
			useStopTask({ tasks: props.tasks, stop, onFail, settleMs: 5 }),
		{ initialProps: { tasks: [task] } },
	);
	return { onFail, view };
}

test("a refused stop fails while the task still runs", async () => {
	const { onFail, view } = render(async () => false);
	await view.result.current("t1");
	expect(onFail.mock.calls).toEqual([[]]);
});

test("a task that ended before the answer is not a failure", async () => {
	const answer = Promise.withResolvers<boolean>();
	const { onFail, view } = render(() => answer.promise);
	const stopping = view.result.current("t1");
	view.rerender({ tasks: [] });
	answer.resolve(false);
	await stopping;
	expect(onFail).not.toHaveBeenCalled();
});

test("a task that leaves the list just after the answer is not a failure", async () => {
	const { onFail, view } = render(async () => false);
	const stopping = view.result.current("t1");
	await Promise.resolve();
	view.rerender({ tasks: [] });
	await stopping;
	expect(onFail).not.toHaveBeenCalled();
});

test("a stop that cannot reach the host fails with its cause", async () => {
	const cause = new Error("Host is not online");
	const { onFail, view } = render(() => Promise.reject(cause));
	await view.result.current("t1");
	expect(onFail.mock.calls).toEqual([[cause]]);
});
