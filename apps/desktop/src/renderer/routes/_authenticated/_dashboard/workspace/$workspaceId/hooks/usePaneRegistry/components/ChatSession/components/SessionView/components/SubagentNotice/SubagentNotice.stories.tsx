import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import {
	expectReachableByTab,
	expectSoundLayout,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, within } from "storybook/test";
import { SubagentNotice } from "./SubagentNotice";

const LONG_TITLE =
	"Plan the migration of every settings page to the new layout and list the risks for each one";
const UNBROKEN =
	"release-notes-writer-for-every-changed-package-in-the-monorepo-since-the-last-tag";

const meta = {
	component: SubagentNotice,
	decorators: [
		(Story, { parameters }) => (
			<div
				className="rounded-xl border"
				style={{ width: parameters.paneWidth ?? 640 }}
				data-testid="frame"
			>
				<Story />
			</div>
		),
	],
	args: {
		target: { name: "Explore" },
		parentTitle: "Fix the flaky login test",
		onBack: fn(),
	},
} satisfies Meta<typeof SubagentNotice>;

export default meta;
type Story = StoryObj<typeof meta>;

const frame = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=frame]") ?? canvasElement;

export const CanMessage: Story = {
	play: async ({ args, canvasElement }) => {
		const parentTitle = "Fix the flaky login test";
		const back = within(canvasElement).getByRole("button", {
			name: (name) =>
				name.startsWith(i18n._(msg({ message: `Back to ${parentTitle}` }))),
		});
		await expectReachableByTab(back, 3);
		await userEvent.keyboard("{Escape}");
		await expect(args.onBack).toHaveBeenCalled();
	},
};

export const NoParentTitle: Story = { args: { parentTitle: null } };

export const BlockedByAgent: Story = {
	args: { target: { name: "Explore", blockedBy: "agent", onStop: fn() } },
};

export const BlockedByNamedAgent: Story = {
	args: {
		agentLabel: "Codex",
		target: { name: "Explore", blockedBy: "agent" },
	},
};

export const Ended: Story = {
	args: { target: { name: "Explore", blockedBy: "ended" } },
};

export const Stopped: Story = {
	args: { target: { name: "Explore", blockedBy: "stopped" } },
};

export const Failed: Story = {
	args: { target: { name: "Explore", blockedBy: "failed" } },
};

export const OldHost: Story = {
	args: { target: { name: "Explore", blockedBy: "host", onStop: fn() } },
};

export const LongNames: Story = {
	args: {
		parentTitle: LONG_TITLE,
		target: { name: LONG_TITLE, blockedBy: "failed", onStop: fn() },
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const UnbrokenNames: Story = {
	args: { parentTitle: UNBROKEN, target: { name: UNBROKEN } },
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Narrow: Story = {
	parameters: { paneWidth: 320 },
	args: {
		parentTitle: LONG_TITLE,
		target: { name: "Explore", blockedBy: "agent", onStop: fn() },
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const NarrowWithoutStop: Story = {
	parameters: { paneWidth: 320 },
	args: {
		parentTitle: LONG_TITLE,
		target: { name: "Explore", blockedBy: "agent" },
	},
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};

export const Wide: Story = {
	parameters: { paneWidth: 896 },
	args: LongNames.args,
	play: async ({ canvasElement }) => expectSoundLayout(frame(canvasElement)),
};
