import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ContextType } from "react";
import { HostWorkspacesContext } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { expect, userEvent, within } from "storybook/test";
import { HostHeader } from "./HostHeader";

const LONG_NAME =
	"buildfarm_worker_eu_central_1_compute_internal_paradev_enterprise_runner_042";
const LONG_MACHINE_ID =
	"9f2c4b7e-3a1d-4e8f-b6c5-2d7a9e1f0c83-5b4a3c2d1e0f-a9b8c7d6e5f4";

const hostWorkspaces = {
	workspaces: [],
	isReady: true,
} as unknown as NonNullable<ContextType<typeof HostWorkspacesContext>>;

function expectInside(child: HTMLElement, frame: HTMLElement) {
	return expect(child.getBoundingClientRect().right).toBeLessThanOrEqual(
		frame.getBoundingClientRect().right + 0.5,
	);
}

const meta = {
	component: HostHeader,
	args: {
		name: "Studio Mac mini",
		isOnline: true,
		machineId: "mac-mini-7f3a",
		canRename: false,
	},
	decorators: [
		(Story) => (
			<HostWorkspacesContext.Provider value={hostWorkspaces}>
				<div data-testid="frame" className="w-[480px]">
					<Story />
				</div>
			</HostWorkspacesContext.Provider>
		),
	],
} satisfies Meta<typeof HostHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Online: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText(/^Online/)).toBeVisible();
	},
};

export const Offline: Story = {
	args: { isOnline: false },
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText(/^Offline/)).toBeVisible();
	},
};

export const Renaming: Story = {
	args: { canRename: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await userEvent.click(
			canvas.getByRole("button", { name: /Studio Mac mini/ }),
		);
		const input = canvas.getByRole("textbox", { name: "Host name" });
		await expect(input).toHaveFocus();
		await expect(input).toHaveValue("Studio Mac mini");
	},
};

export const LongNameAndMachineId: Story = {
	args: { name: LONG_NAME, machineId: LONG_MACHINE_ID, canRename: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const frame = canvas.getByTestId("frame");
		const heading = canvas.getByRole("heading", { name: LONG_NAME });
		await expectInside(heading, frame);
		await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth);
		await expectInside(canvas.getByText(LONG_MACHINE_ID), frame);
		const pencil = canvas.getByRole("button", {
			name: LONG_NAME,
		}).lastElementChild;
		if (!(pencil instanceof SVGElement)) throw new Error("Expected the icon");
		await expect(pencil.getBoundingClientRect().right).toBeLessThanOrEqual(
			frame.getBoundingClientRect().right + 0.5,
		);
	},
};
