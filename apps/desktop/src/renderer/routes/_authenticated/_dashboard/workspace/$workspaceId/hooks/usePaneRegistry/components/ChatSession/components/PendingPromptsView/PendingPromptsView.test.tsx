import { afterEach, expect, test } from "bun:test";
import { cleanup, render } from "@testing-library/react";
import { PendingPromptsView } from "./PendingPromptsView";

afterEach(cleanup);

test("a prompt shown above a status line is laid out as the delivered row, not as sending", () => {
	const view = render(
		<PendingPromptsView
			prompts={[[{ type: "text", text: "Fix the login bug" }]]}
			status={<span>Starting</span>}
		/>,
	);
	expect(view.queryByText("Sending")).toBeNull();
	expect(view.getByLabelText("Copy message")).toBeTruthy();
});
