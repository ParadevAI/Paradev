import { afterAll, afterEach, expect, test } from "bun:test";
import { GlobalRegistrator } from "@happy-dom/global-registrator";

GlobalRegistrator.register({ url: "https://example.test/" });
(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, fireEvent, render } = await import("@testing-library/react");
const { TASKS } = await import("./constants");
const { TaskWindow } = await import("./TaskWindow");

afterEach(cleanup);
afterAll(() => GlobalRegistrator.unregister());

const partsOf = ({ branch, prompt, command, diff }: (typeof TASKS)[number]) => [
	branch,
	prompt.message ?? "",
	command,
	diff[1]?.[2] ?? "",
];

function visibleText(container: HTMLElement) {
	const copy = container.cloneNode(true) as HTMLElement;
	for (const hidden of copy.querySelectorAll(".invisible")) hidden.remove();
	return copy.textContent ?? "";
}

test("selecting a task shows its branch, chat and diff, and hides the others", () => {
	const view = render(<TaskWindow />);

	for (const selected of [...TASKS].reverse()) {
		fireEvent.click(
			view.getByRole("button", { name: new RegExp(selected.name) }),
		);

		expect(view.getByRole("button", { pressed: true }).textContent).toStartWith(
			selected.name,
		);
		const text = visibleText(view.container);
		for (const task of TASKS) {
			const isShown = partsOf(task).map((part) => text.includes(part));
			expect(new Set(isShown)).toEqual(new Set([task === selected]));
		}
	}
});

test("names the workspace states like the app does", () => {
	const view = render(<TaskWindow />);

	expect(
		view.getAllByRole("button").map(({ textContent }) => textContent),
	).toEqual([
		"Settings → modalClaude Code · Needs attention",
		"Command palette v2Codex · In review",
		"Fix flaky auth testsOpenCode · Working",
	]);
});
