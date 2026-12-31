import { msg } from "@lingui/core/macro";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { i18n } from "@superset/i18n";
import { freezeTime } from "renderer/lib/storybook/freezeTime";
import {
	expectInsideBox,
	expectNoPageScroll,
	expectReachableByTab,
} from "renderer/lib/storybook/layoutChecks";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import { collectSessionWork } from "../../../../../../../../../../utils/collectAgentWork";
import { MANY_TASKS, NOW, SHELLS, SUBAGENTS } from "../../fixtures";
import { RunningTasksChip } from "./RunningTasksChip";

const work = (tasks: Parameters<typeof collectSessionWork>[0]) =>
	collectSessionWork(tasks, { terminalId: "terminal-1", sessionId: "s-1" });

const meta = {
	component: RunningTasksChip,
	beforeEach: () => freezeTime(new Date(NOW)),
	decorators: [
		(Story, { parameters }) => (
			<div
				className="@container flex h-40 items-end"
				data-testid="pane"
				style={{ width: parameters.paneWidth ?? 640 }}
			>
				<Story />
			</div>
		),
	],
	args: {
		kind: "subagent",
		work: work(SUBAGENTS),
		onOpen: fn(),
		onStop: fn(async () => {}),
		onMoveToBackground: fn(),
	},
} satisfies Meta<typeof RunningTasksChip>;

export default meta;
type Story = StoryObj<typeof meta>;

const pane = (canvasElement: HTMLElement) =>
	canvasElement.querySelector("[data-testid=pane]") ?? canvasElement;

export const Subagents: Story = {};

export const Shells: Story = {
	args: { kind: "shell", work: work(SHELLS), onOpen: undefined },
};

export const OpenShells: Story = {
	args: { kind: "shell", work: work(SHELLS), onOpen: undefined },
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		expectInsideBox(dialog);
	},
};

export const Open: Story = {
	play: async ({ canvasElement }) => {
		const count = 2;
		const chip = within(canvasElement).getByRole("button", {
			name: (name) =>
				name.startsWith(i18n._(msg({ message: `Subagents · ${count}` }))),
		});
		await expectReachableByTab(chip, 3);
		await userEvent.keyboard("{Enter}");
		await waitFor(() =>
			expect(within(document.body).getByText("Plan")).toBeVisible(),
		);
	},
};

export const OpenManyLongNames: Story = {
	args: {
		work: work(MANY_TASKS).filter((item) => item.kind === "subagent"),
	},
	play: async ({ canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		const dialog = await within(document.body).findByRole("dialog");
		await waitFor(() => expect(dialog).toBeVisible());
		expectInsideBox(dialog);
		expectNoPageScroll();
	},
};

export const Narrow: Story = {
	parameters: { paneWidth: 200 },
	args: { work: work(MANY_TASKS).filter((item) => item.kind === "subagent") },
	play: async ({ canvasElement }) => {
		expectInsideBox(pane(canvasElement));
		expectNoPageScroll();
	},
};
