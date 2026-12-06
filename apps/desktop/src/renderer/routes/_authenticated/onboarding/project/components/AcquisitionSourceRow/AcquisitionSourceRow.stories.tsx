import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { AcquisitionSourceRow } from "./AcquisitionSourceRow";

const QUESTION = "How did you hear about Paradev?";

const meta = {
	component: AcquisitionSourceRow,
	decorators: [
		(Story) => (
			<div className="w-[680px]">
				<Story />
			</div>
		),
	],
	args: {
		value: { source: null, otherText: "" },
		onChange: fn(),
	},
} satisfies Meta<typeof AcquisitionSourceRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Unanswered: Story = {
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		const select = canvas.getByRole("combobox", { name: QUESTION });
		await expect(select).toHaveTextContent("Choose one");
		await expect(
			canvas.queryByRole("button", { name: "Clear answer" }),
		).toBeNull();
		await userEvent.click(select);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("listbox")).toBeVisible());
		await userEvent.click(body.getByRole("option", { name: "Hacker News" }));
		await expect(args.onChange).toHaveBeenCalledWith({
			source: "hacker_news",
			otherText: "",
		});
		await waitFor(() => expect(body.queryByRole("listbox")).toBeNull());
	},
};

export const Open: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("combobox", { name: QUESTION }),
		);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("listbox")).toBeVisible());
		await expect(body.getByText("AI assistants")).toBeVisible();
		await expect(
			body.getByRole("option", { name: "Hacker News" }),
		).toBeVisible();
	},
};

export const Answered: Story = {
	args: { value: { source: "claude", otherText: "" } },
	play: async ({ args, canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("combobox", { name: QUESTION }),
		).toHaveTextContent("Claude");
		await userEvent.click(canvas.getByRole("button", { name: "Clear answer" }));
		await expect(args.onChange).toHaveBeenCalledWith({
			source: null,
			otherText: "",
		});
	},
};

export const OtherEmpty: Story = {
	args: { value: { source: "other", otherText: "" } },
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", {
			name: "Where did you hear about Paradev?",
		});
		await expect(input).toHaveFocus();
		await expect(input).toHaveAttribute("placeholder", "Where? (optional)");
		await userEvent.type(input, "A");
		await expect(args.onChange).toHaveBeenCalledWith({
			source: "other",
			otherText: "A",
		});
	},
};

export const OtherFilled: Story = {
	args: {
		value: {
			source: "other",
			otherText: "A talk at the Rust meetup in Berlin",
		},
	},
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("textbox", {
				name: "Where did you hear about Paradev?",
			}),
		).toHaveValue("A talk at the Rust meetup in Berlin");
	},
};

export const Disabled: Story = {
	args: {
		value: { source: "friend_or_colleague", otherText: "" },
		disabled: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("combobox", { name: QUESTION }),
		).toBeDisabled();
		await expect(
			canvas.getByRole("button", { name: "Clear answer" }),
		).toBeDisabled();
	},
};
