import { afterAll, afterEach, expect, test } from "bun:test";
import { formatAttachmentTag } from "@superset/chat/core";
import type { UserMessage } from "@superset/chat/protocol";
import { mockNative } from "@/lib/testing/mockNative";
import { registerDom, unregisterDom } from "@/lib/testing/registerDom";

registerDom();
afterAll(unregisterDom);
mockNative({
	"@/components/ui/icon": { Icon: () => null },
	"@/components/ui/textarea": {
		Textarea: ({
			accessibilityLabel,
			editable,
			value,
			onChangeText,
		}: {
			accessibilityLabel: string;
			editable: boolean;
			value: string;
			onChangeText: (text: string) => void;
		}) => (
			<textarea
				aria-label={accessibilityLabel}
				disabled={!editable}
				onChange={(event) => onChangeText(event.target.value)}
				value={value}
			/>
		),
	},
});
const { cleanup, fireEvent, render, waitFor } = await import(
	"@testing-library/react"
);
const { QueuedPromptRow } = await import("./QueuedPromptRow");

afterEach(cleanup);

const PROMPT: UserMessage = {
	id: "prompt-1",
	kind: "user_message",
	startedAtMs: 1,
	queued: true,
	content: [
		{
			type: "text",
			text: `Fix the build\n${formatAttachmentTag({ path: ".superset/attachments/build.log", type: "text/plain" })}`,
		},
	],
};

function edit(
	onUpdate: (prompt: UserMessage, text: string) => Promise<boolean>,
) {
	const noop = () => {};
	const view = render(
		<QueuedPromptRow
			actionable
			onEditingChange={noop}
			onEditorLayout={() => {}}
			onRemove={noop}
			onSteer={noop}
			onUpdate={onUpdate}
			prompt={PROMPT}
		/>,
	);
	const editor = () =>
		view.queryByRole<HTMLTextAreaElement>("textbox", {
			name: "Edit queued message",
		});
	const button = (name: string) =>
		view.getByRole<HTMLButtonElement>("button", { name });
	const type = (value: string) =>
		fireEvent.change(editor() as HTMLElement, { target: { value } });
	fireEvent.click(button("Edit queued message"));
	return { view, editor, button, type };
}

test("the editor holds only the typed text, and keeps it when the host refuses the save", async () => {
	const saves: string[] = [];
	let accepts = false;
	const { editor, button, type } = edit(async (_prompt, text) => {
		saves.push(text);
		return accepts;
	});
	expect(editor()?.value).toBe("Fix the build");
	type("Fix the tests");

	fireEvent.click(button("Save"));
	expect(button("Save").disabled).toBe(true);
	await waitFor(() => expect(button("Save").disabled).toBe(false));
	expect(editor()?.value).toBe("Fix the tests");

	accepts = true;
	fireEvent.click(button("Save"));
	await waitFor(() => expect(editor()).toBeNull());
	expect(saves).toEqual(["Fix the tests", "Fix the tests"]);
});

test("Cancel, an empty text and an unchanged text send nothing to the host", () => {
	const saves: string[] = [];
	const { editor, button, type } = edit(async (_prompt, text) => {
		saves.push(text);
		return true;
	});
	type("  ");
	expect(button("Save").disabled).toBe(true);
	fireEvent.click(button("Cancel"));
	expect(editor()).toBeNull();

	fireEvent.click(button("Edit queued message"));
	expect(editor()?.value).toBe("Fix the build");
	fireEvent.click(button("Save"));
	expect(editor()).toBeNull();
	expect(saves).toEqual([]);
});
