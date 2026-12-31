import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ApprovalRequest } from "@superset/chat/protocol";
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
			<div className="w-[28rem] max-w-full">
				<Story />
			</div>
		),
	],
	args: { approvals: [first], onRespond: fn() },
} satisfies Meta<typeof OptionalQuestions>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Single: Story = {};
export const Multiple: Story = {
	args: { approvals: [first, second] },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /Should I include/ }),
		);
		const dialog = within(
			await within(canvasElement.ownerDocument.body).findByRole("dialog"),
		);
		await userEvent.type(dialog.getByRole("textbox"), "Keep local");
		await expect(args.onRespond).not.toHaveBeenCalled();
		await userEvent.click(dialog.getByRole("button", { name: "Submit" }));
		await expect(args.onRespond).toHaveBeenCalledWith("two", {
			type: "form",
			values: { note: "Keep local" },
		});
		await userEvent.keyboard("{Escape}");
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
		approvals: [
			{ ...first, id: "permission", form: undefined },
			{ ...first, id: "expired", status: "stale" },
			{ ...first, id: "child", parentItemId: "child-agent" },
			second,
		],
	},
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getAllByRole("listitem")).toHaveLength(
			1,
		);
	},
};
