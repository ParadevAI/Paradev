import type { Meta, StoryObj } from "@storybook/react-vite";
import { Label } from "@superset/ui/label";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { EnvironmentName } from "./EnvironmentName";

const meta = {
	component: EnvironmentName,
	args: {
		id: "environment-name",
		name: "monorepo",
		disabled: false,
		onRename: fn(async () => {}),
	},
	decorators: [
		(Story) => (
			<div className="flex w-96 items-center rounded-lg border border-border/70">
				<Label
					className="w-28 shrink-0 pl-3 text-xs font-normal text-muted-foreground"
					htmlFor="environment-name"
				>
					Name
				</Label>
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof EnvironmentName>;

export default meta;
type Story = StoryObj<typeof meta>;

export const RenameWithEnter: Story = {
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", { name: "Name" });
		await userEvent.clear(input);
		await userEvent.type(input, "  monorepo-small {Enter}");
		await expect(args.onRename).toHaveBeenCalledTimes(1);
		await expect(args.onRename).toHaveBeenCalledWith("monorepo-small");
		await expect(input).toHaveValue("monorepo-small");
		await expect(input).toHaveFocus();
	},
};

export const EscapeRestoresTheName: Story = {
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", { name: "Name" });
		await userEvent.type(input, "-draft{Escape}");
		await expect(input).toHaveValue("monorepo");
		await userEvent.tab();
		await expect(args.onRename).not.toHaveBeenCalled();
	},
};

export const EmptyNameIsNotSaved: Story = {
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", { name: "Name" });
		await userEvent.clear(input);
		await userEvent.tab();
		await expect(input).toHaveValue("monorepo");
		await expect(args.onRename).not.toHaveBeenCalled();
	},
};

export const UntouchedNameWithOuterSpacesIsNotSaved: Story = {
	args: { name: " monorepo " },
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", { name: "Name" });
		await userEvent.click(input);
		await userEvent.tab();
		await expect(input).toHaveValue(" monorepo ");
		await expect(args.onRename).not.toHaveBeenCalled();
	},
};

export const LockedWhileSaving: Story = {
	args: { onRename: fn(() => new Promise<never>(() => {})) },
	play: async ({ args, canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", { name: "Name" });
		await userEvent.type(input, "-small{Enter}");
		await expect(input).toHaveAttribute("readonly");
		await expect(input).toBeEnabled();
		await userEvent.tab();
		await expect(args.onRename).toHaveBeenCalledTimes(1);
	},
};

export const FailedSaveRestoresTheName: Story = {
	args: {
		onRename: fn(async () => {
			throw new Error("Environment update failed");
		}),
	},
	play: async ({ canvasElement }) => {
		const input = within(canvasElement).getByRole("textbox", { name: "Name" });
		await userEvent.type(input, "-small{Enter}");
		await waitFor(() => expect(input).toHaveValue("monorepo"));
	},
};

export const ReadOnly: Story = { args: { disabled: true } };
