import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ApprovalRequest } from "@superset/chat/protocol";
import { useState } from "react";
import { expect, fn, userEvent, within } from "storybook/test";
import { OptionalQuestions } from "./OptionalQuestions";

function question(id: string, title: string): ApprovalRequest {
	return {
		id,
		title,
		kind: "approval_request",
		targetItemId: null,
		status: "pending",
		startedAtMs: 1,
		form: {
			message: title,
			nonBlocking: true,
			fields: [{ id: "note", input: "text" }],
		},
	};
}

const first = question("one", "Which design should I use?");
const second = question(
	"two",
	"Should I include the screenshots in the walkthrough or keep them local?",
);
const meta = {
	component: OptionalQuestions,
	decorators: [
		(Story) => (
			<div className="h-full w-[28rem] max-w-full">
				<Story />
			</div>
		),
	],
	args: {
		approvals: [first],
		onRespond: fn(),
		selectedId: null,
		onSelect: fn(),
		activeTurnId: null,
		items: new Map(
			[first, second].map((item) => [item.id, { item, turnId: "turn" }]),
		),
	},
	render: function Example(args) {
		const [selectedId, setSelectedId] = useState<string | null>(
			args.selectedId,
		);
		return (
			<OptionalQuestions
				{...args}
				selectedId={selectedId}
				onSelect={setSelectedId}
			/>
		);
	},
} satisfies Meta<typeof OptionalQuestions>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Single: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button", { name: first.title });
		const chevron = trigger.querySelector('[data-slot="disclosure-chevron"]');
		if (!chevron) throw new Error("Missing question chevron");
		const skip = canvas.getByRole("button", { name: "Skip" });
		const left = chevron.getBoundingClientRect().left;
		await expect(left).toBeGreaterThanOrEqual(
			skip.getBoundingClientRect().right,
		);
		await userEvent.click(chevron);
		await expect(trigger).toHaveAttribute("aria-expanded", "true");
		await expect(chevron.getBoundingClientRect().left).toBe(left);
		await userEvent.click(trigger);
		await userEvent.click(canvas.getByRole("button", { name: "Skip" }));
		await expect(trigger).toHaveAttribute("aria-expanded", "false");
		await expect(args.onRespond).toHaveBeenCalledWith(first.id, {
			type: "decline",
		});
	},
};

export const Running: Story = {
	args: { activeTurnId: "turn" },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const trigger = canvas.getByRole("button", { name: first.title });
		await expect(trigger).toHaveAttribute("aria-expanded", "true");
		await userEvent.type(canvas.getByRole("textbox"), "Use the second draft");
		await userEvent.keyboard("{Escape}");
		await expect(trigger).toHaveFocus();
		await expect(trigger).toHaveAttribute("aria-expanded", "false");
		await userEvent.click(trigger);
		await expect(canvas.getByRole("textbox")).toHaveValue(
			"Use the second draft",
		);
	},
};

export const Multiple: Story = {
	args: { approvals: [first, second], activeTurnId: "turn" },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.type(canvas.getByRole("textbox"), "Blue");
		await userEvent.click(
			canvas.getByRole("button", { name: /Should I include/ }),
		);
		await expect(canvas.getAllByRole("textbox")).toHaveLength(1);
		await userEvent.type(canvas.getByRole("textbox"), "Keep local");
		await expect(args.onRespond).not.toHaveBeenCalled();
		await userEvent.click(canvas.getByRole("button", { name: "Submit" }));
		await expect(args.onRespond).toHaveBeenCalledWith("two", {
			type: "form",
			values: { note: "Keep local" },
		});
		await userEvent.click(canvas.getByRole("button", { name: first.title }));
		await expect(canvas.getByRole("textbox")).toHaveValue("Blue");
		await userEvent.click(canvas.getByRole("button", { name: first.title }));
		await expect(canvas.queryByRole("textbox")).toBeNull();
		const [skip] = canvas.getAllByRole("button", { name: "Skip" });
		if (!skip) throw new Error("Missing Skip button");
		await userEvent.click(skip);
		await expect(args.onRespond).toHaveBeenCalledWith("one", {
			type: "decline",
		});
	},
};
export const OnlyOptional: Story = {
	args: {
		activeTurnId: "turn",
		approvals: [
			{ ...first, id: "permission", form: undefined },
			{ ...first, id: "expired", status: "stale" },
			{ ...first, id: "child", parentItemId: "child-agent" },
			second,
		],
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByRole("textbox")).toBeNull();
		await expect(within(canvasElement).getAllByRole("listitem")).toHaveLength(
			1,
		);
	},
};

export const SelectedBelowFold: Story = {
	decorators: [
		(Story) => (
			<div className="h-[28rem]">
				<Story />
			</div>
		),
	],
	args: {
		approvals: [
			...Array.from({ length: 6 }, (_, i) =>
				question(String(i), `What should I include in section ${i + 1}?`),
			),
			second,
		],
		selectedId: second.id,
	},
	play: async ({ canvasElement }) => {
		const field = within(canvasElement).getByRole("textbox");
		const { x, y } = field.getBoundingClientRect();
		await expect(
			canvasElement.ownerDocument.elementFromPoint(x + 5, y + 5),
		).toBe(field);
	},
};
