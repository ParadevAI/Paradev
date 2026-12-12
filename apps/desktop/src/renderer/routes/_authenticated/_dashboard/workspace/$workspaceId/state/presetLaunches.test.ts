import { describe, expect, it, mock, spyOn } from "bun:test";
import {
	afterPresetTerminalStart,
	runPresetOnce,
	startPresetTerminal,
	waitForPresetTerminalCreations,
} from "./presetLaunches";

describe("preset launches", () => {
	it("shares a pending launch for the same preset in the same workspace", async () => {
		const hold = Promise.withResolvers<void>();
		const start = mock(() => hold.promise);
		const independent = mock(async () => {});
		const first = runPresetOnce("workspace", "pi", start);
		expect(runPresetOnce("workspace", "pi", start)).toBe(first);
		await Promise.all([
			runPresetOnce("workspace", "codex", independent),
			runPresetOnce("another", "pi", independent),
		]);
		expect(start).toHaveBeenCalledTimes(1);
		expect(independent).toHaveBeenCalledTimes(2);
		hold.resolve();
		await first;
		await runPresetOnce("workspace", "pi", start);
		expect(start).toHaveBeenCalledTimes(2);
	});

	it("lets the user retry after a launch fails", async () => {
		const failed = runPresetOnce("ws", "codex", async () => {
			throw new Error("offline");
		});
		await expect(failed).rejects.toThrow("offline");
		const retry = mock(async () => {});
		await runPresetOnce("ws", "codex", retry);
		expect(retry).toHaveBeenCalledTimes(1);
	});

	it("keeps a failed multi-pane launch pending until the other creation settles", async () => {
		const remaining = Promise.withResolvers<string>();
		const failing = Promise.withResolvers<string>();
		const firstError = new Error("first terminal failed");
		const reportError = mock((_error: unknown) => {});
		const retry = mock(async () => {});
		const initial = runPresetOnce("workspace", "multi-pane", async () => {
			try {
				await waitForPresetTerminalCreations(
					[remaining.promise, failing.promise],
					() => {},
				);
			} catch (error) {
				reportError(error);
			}
		});

		failing.reject(firstError);
		try {
			await new Promise<void>((resolve) => setImmediate(resolve));
			expect(runPresetOnce("workspace", "multi-pane", retry)).toBe(initial);
			expect(reportError).not.toHaveBeenCalled();
		} finally {
			remaining.reject(new Error("second terminal failed"));
			await initial;
		}

		expect(reportError).toHaveBeenCalledTimes(1);
		expect(reportError).toHaveBeenCalledWith(firstError);
		await runPresetOnce("workspace", "multi-pane", retry);
		expect(retry).toHaveBeenCalledTimes(1);
	});

	it("waits for the pending terminal before running its cleanup", async () => {
		const hold = Promise.withResolvers<void>();
		const dispose = mock(() => {});
		const create = startPresetTerminal("new-id", () => hold.promise);
		afterPresetTerminalStart("new-id", dispose);
		expect(dispose).not.toHaveBeenCalled();
		hold.resolve();
		await create;
		expect(dispose).toHaveBeenCalledTimes(1);
	});
});

it("shows created terminals before reporting a partial launch failure", async () => {
	const shown: string[][] = [];
	await expect(
		waitForPresetTerminalCreations(
			[
				Promise.resolve("one"),
				Promise.reject(new Error("broken")),
				Promise.resolve("three"),
			],
			(ids) => shown.push(ids),
		),
	).rejects.toThrow("broken");
	expect(shown).toEqual([["one", "three"]]);
});

it.each([
	false,
	true,
])("closes successful terminal sessions when the destination tab closes (partial: %s)", async (partial) => {
	const pending = Promise.withResolvers<string>();
	const shown = mock(() => {});
	const close = mock(async (_id: string) => {});
	let tabOpen = true;
	const creationError = new Error("create failed");
	const launch = waitForPresetTerminalCreations(
		[
			pending.promise,
			partial ? Promise.reject(creationError) : Promise.resolve("two"),
		],
		shown,
		{ isOpen: () => tabOpen, close },
	);
	tabOpen = false;
	pending.resolve("one");
	if (partial) await expect(launch).rejects.toThrow("create failed");
	else await launch;
	expect(shown).not.toHaveBeenCalled();
	expect(close.mock.calls).toEqual(partial ? [["one"]] : [["one"], ["two"]]);
});

it("preserves the creation error and logs the failed cleanup", async () => {
	const creationFailure = new Error("create failed");
	const cleanupFailure = new Error("cleanup failed");
	const close = mock(async () => {
		throw cleanupFailure;
	});
	const warn = spyOn(console, "warn").mockImplementation(() => {});
	try {
		await expect(
			waitForPresetTerminalCreations(
				[Promise.resolve("one"), Promise.reject(creationFailure)],
				mock(() => {}),
				{ isOpen: () => false, close },
			),
		).rejects.toBe(creationFailure);
		expect(close).toHaveBeenCalledWith("one");
		expect(warn).toHaveBeenCalledWith(
			"Failed to kill terminal for closed preset tab",
			{ terminalId: "one", error: cleanupFailure },
		);
	} finally {
		warn.mockRestore();
	}
});
