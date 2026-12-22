import { afterEach, expect, test } from "bun:test";
import type { BackgroundTask } from "@superset/chat/protocol";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { ComposerChips } from "./ComposerChips";

afterEach(cleanup);

const shell = (id: string): BackgroundTask => ({
	id,
	kind: "process",
	name: `npm run ${id}`,
	canStop: true,
	startedAtMs: Date.now(),
});

const subagent = (id: string): BackgroundTask => ({
	id,
	kind: "subagent",
	name: id,
	canStop: true,
	startedAtMs: Date.now(),
});

const chips = (
	backgroundTasks: BackgroundTask[],
	onStopTask: (taskId: string) => Promise<void> = async () => {},
	hiddenSubagents?: ReadonlySet<string>,
	onOpenSubagent: (taskId: string) => void = () => {},
) => (
	<ComposerChips
		backgroundTasks={backgroundTasks}
		hiddenSubagents={hiddenSubagents}
		liveRefreshKey={0}
		onMoveToBackground={() => {}}
		onOpenSubagent={onOpenSubagent}
		onStopTask={onStopTask}
		runningTurnId={null}
		sessionId="session"
		terminalId="terminal"
	/>
);

const openList = () =>
	act(() => {
		fireEvent.click(screen.getByRole("button", { name: /Background/ }));
	});

test("a list left open when its last task ended stays closed for the next task", () => {
	const view = render(chips([shell("dev")]));
	openList();
	expect(screen.queryByText("npm run dev")).not.toBeNull();

	view.rerender(chips([]));
	view.rerender(chips([shell("build")]));

	expect(screen.queryByRole("button", { name: /Background/ })).not.toBeNull();
	expect(screen.queryByText("npm run build")).toBeNull();
});

test("opening the list focuses the list itself, not a stop button", () => {
	render(chips([shell("dev")]));
	openList();
	expect(document.activeElement?.getAttribute("role")).toBe("dialog");
	expect(document.activeElement?.textContent).toContain("npm run dev");
});

test("a second click on stop while the first is pending sends no request", () => {
	const stops: string[] = [];
	render(
		chips([shell("dev")], (taskId) => {
			stops.push(taskId);
			return new Promise(() => {});
		}),
	);
	openList();
	const stop = screen.getByRole("button", { name: "Stop npm run dev" });
	act(() => {
		fireEvent.click(stop);
	});
	act(() => {
		fireEvent.click(stop);
	});
	expect(stops).toEqual(["dev"]);
});

test("a foreground subagent leaves its chip to the turn, background shells keep theirs", () => {
	render(
		chips(
			[subagent("review"), shell("dev")],
			async () => {},
			new Set(["review"]),
		),
	);
	expect(screen.queryByRole("button", { name: /Subagents/ })).toBeNull();
	expect(screen.queryByRole("button", { name: /Background/ })).not.toBeNull();
});

test("an earlier background subagent keeps its chip while a foreground one runs", () => {
	render(
		chips(
			[subagent("review"), subagent("lint")],
			async () => {},
			new Set(["review"]),
		),
	);
	act(() => {
		fireEvent.click(screen.getByRole("button", { name: /Subagent/ }));
	});
	expect(screen.queryByText("lint")).not.toBeNull();
	expect(screen.queryByText("review")).toBeNull();
});

test("a background shell row is plain text, and its stop button is not hidden", () => {
	render(chips([shell("dev")]));
	openList();
	expect(screen.getByText("npm run dev").closest("button")).toBeNull();
	const stop = screen.getByRole("button", { name: "Stop npm run dev" });
	expect(stop.parentElement?.classList.contains("hidden")).toBe(false);
});

test("a background shell row shows move to background only while in use", () => {
	render(chips([{ ...shell("dev"), canBackground: true }]));
	openList();
	const move = screen.getByRole("button", {
		name: "Move npm run dev to background",
	});
	expect(move.classList.contains("hidden")).toBe(true);
	expect(move.classList.contains("flex")).toBe(false);
	expect(move.classList.contains("group-hover:flex")).toBe(true);
	expect(move.classList.contains("group-focus-within:flex")).toBe(true);
});

test("clicking a subagent row opens that subagent", () => {
	const opened: string[] = [];
	render(
		chips([subagent("review")], undefined, undefined, (taskId) => {
			opened.push(taskId);
		}),
	);
	act(() => {
		fireEvent.click(screen.getByRole("button", { name: /Subagents/ }));
	});
	act(() => {
		fireEvent.click(screen.getByText("review"));
	});
	expect(opened).toEqual(["review"]);
});
