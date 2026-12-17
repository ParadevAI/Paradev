import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { WorkingFor } from "./WorkingFor";

const NOW_MS = 1_000_000;

function freezeNow() {
	const now = spyOn(Date, "now").mockReturnValue(NOW_MS);
	return () => now.mockRestore();
}

afterEach(cleanup);

test("a finished turn with no measurable time shows no line", () => {
	const view = render(<WorkingFor completedAtMs={5} startedAtMs={5} />);
	expect(view.container.firstChild).toBeNull();
});

test("a finished turn that took time still says how long", () => {
	const view = render(<WorkingFor completedAtMs={8000} startedAtMs={0} />);
	expect(view.container.firstChild).not.toBeNull();
});

test("a finished turn with a toggle keeps it reachable", () => {
	const view = render(
		<WorkingFor completedAtMs={5} onToggle={() => {}} startedAtMs={5} />,
	);
	expect(view.getByRole("button")).toBeTruthy();
});

test("a turn waiting on the user says so instead of counting", () => {
	const view = render(<WorkingFor startedAtMs={0} waiting />);
	expect(view.getByText("Needs input")).toBeTruthy();
	expect(view.queryByText(/Working for/)).toBeNull();
});

test("a turn the user stopped says when, instead of how long it worked", () => {
	const view = render(
		<WorkingFor completedAtMs={95_000} startedAtMs={0} stopped />,
	);
	expect(view.getByText("You stopped after 1m 35s")).toBeTruthy();
	expect(view.queryByText(/Worked for/)).toBeNull();
});

test("a turn held open only by background work says so instead of counting", () => {
	const view = render(<WorkingFor background startedAtMs={0} />);
	expect(view.getAllByText("Waiting on background work")).toHaveLength(2);
	expect(view.getByRole("status").textContent).toBe(
		"Waiting on background work",
	);
	expect(view.queryByText(/Working for/)).toBeNull();
});

test("a running turn's clock is not announced as a status", () => {
	const view = render(<WorkingFor startedAtMs={0} />);
	expect(view.getByRole("status").textContent).toBe("");
});

test("a turn that shows nothing after a step says how long it has been thinking", () => {
	const restore = freezeNow();
	try {
		const view = render(
			<WorkingFor
				startedAtMs={NOW_MS - 125_000}
				thinkingSinceMs={NOW_MS - 66_000}
			/>,
		);
		expect(
			view.getByText("Working for 2m 5s · Thinking for 1m 6s"),
		).toBeTruthy();
	} finally {
		restore();
	}
});

test("a turn that has shown nothing yet only says it is thinking", () => {
	const restore = freezeNow();
	try {
		const view = render(
			<WorkingFor
				startedAtMs={NOW_MS - 12_000}
				thinkingSinceMs={NOW_MS - 12_000}
			/>,
		);
		expect(view.getByText("Thinking for 12s")).toBeTruthy();
	} finally {
		restore();
	}
});

test("a turn that has only just started does not claim to be thinking", () => {
	const restore = freezeNow();
	try {
		const view = render(
			<WorkingFor
				startedAtMs={NOW_MS - 3_000}
				thinkingSinceMs={NOW_MS - 3_000}
			/>,
		);
		expect(view.getByText("Working for 3s")).toBeTruthy();
		expect(view.queryByText(/Thinking/)).toBeNull();
	} finally {
		restore();
	}
});

test("a short pause between two steps keeps the plain clock", () => {
	const restore = freezeNow();
	try {
		const view = render(
			<WorkingFor
				startedAtMs={NOW_MS - 40_000}
				thinkingSinceMs={NOW_MS - 2_000}
			/>,
		);
		expect(view.getByText("Working for 40s")).toBeTruthy();
	} finally {
		restore();
	}
});
