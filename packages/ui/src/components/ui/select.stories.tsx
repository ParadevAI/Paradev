import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import {
	Select,
	SelectContent,
	SelectGroup,
	SelectItem,
	SelectLabel,
	SelectSeparator,
	SelectTrigger,
	SelectValue,
} from "./select";

const timeZones = [
	"Pacific/Honolulu",
	"America/Anchorage",
	"America/Los_Angeles",
	"America/Denver",
	"America/Chicago",
	"America/New_York",
	"America/Sao_Paulo",
	"Atlantic/Reykjavik",
	"Europe/London",
	"Europe/Berlin",
	"Europe/Helsinki",
	"Africa/Nairobi",
	"Asia/Dubai",
	"Asia/Kolkata",
	"Asia/Bangkok",
	"Asia/Ho_Chi_Minh",
	"Asia/Singapore",
	"Asia/Tokyo",
	"Australia/Sydney",
	"Pacific/Auckland",
];

function AgentItems() {
	return (
		<>
			<SelectGroup>
				<SelectLabel>Installed</SelectLabel>
				<SelectItem value="claude">Claude Code</SelectItem>
				<SelectItem value="codex">Codex</SelectItem>
				<SelectItem value="gemini">Gemini CLI</SelectItem>
			</SelectGroup>
			<SelectSeparator />
			<SelectGroup>
				<SelectLabel>Not installed</SelectLabel>
				<SelectItem value="amp" disabled>
					Amp
				</SelectItem>
				<SelectItem value="opencode" disabled>
					OpenCode
				</SelectItem>
			</SelectGroup>
		</>
	);
}

const meta = {
	title: "UI/Select",
	component: Select,
	args: { onValueChange: fn(), onOpenChange: fn() },
	decorators: [
		(Story) => (
			<div className="h-[420px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<Select {...args}>
			<SelectTrigger className="w-56" aria-label="Agent">
				<SelectValue placeholder="Choose an agent" />
			</SelectTrigger>
			<SelectContent>
				<AgentItems />
			</SelectContent>
		</Select>
	),
} satisfies Meta<typeof Select>;

export default meta;
type Story = StoryObj<typeof meta>;

const listIsOpen: Story["play"] = async () => {
	await waitFor(() =>
		expect(within(document.body).getByRole("listbox")).toBeVisible(),
	);
};

export const Placeholder: Story = {};

export const WithValue: Story = { args: { defaultValue: "codex" } };

export const Small: Story = {
	args: { defaultValue: "claude" },
	render: (args) => (
		<Select {...args}>
			<SelectTrigger size="sm" className="w-56" aria-label="Agent">
				<SelectValue placeholder="Choose an agent" />
			</SelectTrigger>
			<SelectContent>
				<AgentItems />
			</SelectContent>
		</Select>
	),
};

export const Disabled: Story = {
	args: { defaultValue: "claude", disabled: true },
};

export const Invalid: Story = {
	args: { required: true },
	render: (args) => (
		<div className="grid gap-2">
			<Select {...args}>
				<SelectTrigger
					className="w-56"
					aria-label="Agent"
					aria-invalid
					aria-describedby="agent-error"
				>
					<SelectValue placeholder="Choose an agent" />
				</SelectTrigger>
				<SelectContent>
					<AgentItems />
				</SelectContent>
			</Select>
			<p id="agent-error" className="text-destructive text-sm">
				Choose an agent to start the workspace.
			</p>
		</div>
	),
};

export const Open: Story = {
	args: { defaultValue: "codex", defaultOpen: true },
	play: listIsOpen,
};

export const OpenedByClick: Story = {
	play: async (context) => {
		await userEvent.click(
			within(context.canvasElement).getByRole("combobox", { name: "Agent" }),
		);
		await listIsOpen(context);
		await userEvent.click(
			within(document.body).getByRole("option", { name: "Gemini CLI" }),
		);
		await expect(context.args.onValueChange).toHaveBeenCalledWith("gemini");
	},
};

export const LongListOpen: Story = {
	args: { defaultValue: "Asia/Ho_Chi_Minh", defaultOpen: true },
	render: (args) => (
		<Select {...args}>
			<SelectTrigger className="w-64" aria-label="Time zone">
				<SelectValue placeholder="Choose a time zone" />
			</SelectTrigger>
			<SelectContent className="max-h-56">
				{timeZones.map((zone) => (
					<SelectItem key={zone} value={zone}>
						{zone}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	),
	play: listIsOpen,
};

export const ItemAlignedOpen: Story = {
	args: { defaultValue: "gemini", defaultOpen: true },
	render: (args) => (
		<div className="pt-24">
			<Select {...args}>
				<SelectTrigger className="w-56" aria-label="Agent">
					<SelectValue placeholder="Choose an agent" />
				</SelectTrigger>
				<SelectContent position="item-aligned">
					<AgentItems />
				</SelectContent>
			</Select>
		</div>
	),
	play: listIsOpen,
};
