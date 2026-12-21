import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { TranscriptHarnessProvider } from "../../providers/TranscriptHarnessProvider";
import { TranscriptPluginsProvider } from "../../providers/TranscriptPluginsProvider";
import { freezeNow, TOOLS } from "./fixtures";
import {
	expectEllipsisWhereCut,
	expectLaidOut,
	NARROW_PANE,
	paneDecorator,
	WIDE_PANE,
} from "./storyChecks";
import { ToolCallRow } from "./ToolCallRow";

const meta = {
	component: ToolCallRow,
	decorators: [paneDecorator],
	beforeEach: () => freezeNow(),
	args: { item: TOOLS.edited },
} satisfies Meta<typeof ToolCallRow>;

export default meta;
type Story = StoryObj<typeof meta>;

async function openRow(canvasElement: HTMLElement, name: string | RegExp) {
	const canvas = within(canvasElement);
	await userEvent.click(canvas.getByRole("button", { name }));
	await waitFor(() =>
		expect(
			canvas.getAllByRole("button", { name })[0]?.getAttribute("aria-expanded"),
		).toBe("true"),
	);
}

export const Edited: Story = {};

export const Editing: Story = { args: { item: TOOLS.editing } };

export const Created: Story = { args: { item: TOOLS.created } };

export const Deleted: Story = { args: { item: TOOLS.deleted } };

export const EditFailed: Story = { args: { item: TOOLS.editFailed } };

export const EditDenied: Story = { args: { item: TOOLS.editDeclined } };

export const EditStopped: Story = { args: { item: TOOLS.editCanceled } };

export const EditOpen: Story = {
	play: async ({ canvasElement }) => openRow(canvasElement, /^Edited/),
};

export const Command: Story = { args: { item: TOOLS.command } };

export const CommandOpen: Story = {
	args: { item: TOOLS.command },
	play: async ({ canvasElement }) =>
		openRow(canvasElement, "bun test packages/billing"),
};

export const CommandFailedOpen: Story = {
	args: { item: TOOLS.commandFailed },
	play: async ({ canvasElement }) =>
		openRow(canvasElement, "bun run typecheck"),
};

export const CommandRunningOpen: Story = {
	args: { item: TOOLS.commandRunning },
	play: async ({ canvasElement }) => openRow(canvasElement, /^Running/),
};

export const ShellRead: Story = { args: { item: TOOLS.read } };

export const ShellReadOpen: Story = {
	args: { item: TOOLS.read },
	play: async ({ canvasElement }) => openRow(canvasElement, /total\.ts/),
};

export const ShellSearch: Story = { args: { item: TOOLS.search } };

export const ShellListRunning: Story = { args: { item: TOOLS.list } };

export const FetchOpen: Story = {
	args: { item: TOOLS.fetch },
	play: async ({ canvasElement }) => openRow(canvasElement, /^Fetch/),
};

export const NoBody: Story = {
	args: { item: TOOLS.noBody },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("button", { name: "Read README.md" }),
		).toBeDisabled();
	},
};

export const PluginTool: Story = {
	args: { item: TOOLS.plugin },
	decorators: [
		(Story) => (
			<TranscriptPluginsProvider
				value={[{ name: "linear", displayName: "Linear", description: "" }]}
			>
				<Story />
			</TranscriptPluginsProvider>
		),
	],
};

export const PluginToolHyphenated: Story = {
	args: { item: TOOLS.pluginPdevHyphenated },
	decorators: [
		(Story) => (
			<TranscriptHarnessProvider value="pdev-acp">
				<TranscriptPluginsProvider
					value={[
						{
							name: "google-calendar",
							displayName: "Google Calendar",
							description: "",
						},
					]}
				>
					<Story />
				</TranscriptPluginsProvider>
			</TranscriptHarnessProvider>
		),
	],
};

export const PluginToolNotInstalled: Story = { args: { item: TOOLS.plugin } };

export const ParadevTaskChip: Story = { args: { item: TOOLS.paradevTask } };

export const KeyboardOpens: Story = {
	args: { item: TOOLS.command },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.tab();
		const trigger = canvas.getByRole("button", {
			name: "bun test packages/billing",
		});
		await expect(trigger).toHaveFocus();
		await userEvent.keyboard("{Enter}");
		await expect(await canvas.findByText("exit 0")).toBeVisible();
	},
};

export const LongTitleNarrow: Story = {
	args: { item: TOOLS.longTitle },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^Run the full/);
		await expectLaidOut(canvasElement);
	},
};

export const RunningLongTitleNarrow: Story = {
	args: { item: { ...TOOLS.longTitle, status: "running" } },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await expectLaidOut(canvasElement);
		await expectEllipsisWhereCut(canvasElement);
	},
};

export const UnbrokenTitleNarrow: Story = {
	args: { item: TOOLS.unbrokenTitle },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^ThisIsOneVeryLong/);
		await expectLaidOut(canvasElement);
	},
};

export const LongPathNarrow: Story = {
	args: { item: TOOLS.editLongPath },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongDirectoryOpenNarrow: Story = {
	args: { item: TOOLS.editLongDirectory },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^Edited/);
		await expectLaidOut(canvasElement);
	},
};

export const LongFileNameOpenNarrow: Story = {
	args: { item: TOOLS.editLongPath },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^Edited/);
		await expect(
			within(canvasElement).getByRole("button", { name: "Copy path" }),
		).toBeVisible();
		await expectLaidOut(canvasElement);
	},
};

export const LongReadPathNarrow: Story = {
	args: { item: TOOLS.readLongPath },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongCommandOpenNarrow: Story = {
	args: { item: TOOLS.commandLong },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^bun run scripts/);
		await expectLaidOut(canvasElement);
	},
};

export const ParadevTaskChipNarrow: Story = {
	args: { item: TOOLS.paradevTask },
	parameters: { paneWidth: NARROW_PANE },
	play: async ({ canvasElement }) => expectLaidOut(canvasElement),
};

export const LongCommandOpenWide: Story = {
	args: { item: TOOLS.commandLong },
	parameters: { paneWidth: WIDE_PANE },
	play: async ({ canvasElement }) => {
		await openRow(canvasElement, /^bun run scripts/);
		await expectLaidOut(canvasElement);
	},
};
