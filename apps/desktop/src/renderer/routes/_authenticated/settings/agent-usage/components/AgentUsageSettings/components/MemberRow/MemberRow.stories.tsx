import type { Meta, StoryObj } from "@storybook/react-vite";
import { expectSoundLayout } from "renderer/lib/storybook/layoutChecks";
import { expect, fn, within } from "storybook/test";
import {
	JONAS,
	LONG_EMAIL,
	LONG_MEMBER,
	LONG_NAME,
	MAYA,
	PRIYA,
} from "../../fixtures";
import { MemberRow } from "./MemberRow";

const meta = {
	component: MemberRow,
	args: { member: MAYA, open: false, onToggle: fn() },
	decorators: [
		(Story, { parameters }) => (
			<ul
				data-testid="frame"
				className="rounded-lg border"
				style={{ width: parameters.paneWidth ?? 880 }}
			>
				<Story />
			</ul>
		),
	],
} satisfies Meta<typeof MemberRow>;

export default meta;
type Story = StoryObj<typeof meta>;

const frameOf = (canvasElement: HTMLElement) =>
	within(canvasElement).getByTestId("frame");

export const Closed: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).getByText("4.1K")).toBeVisible();
		expectSoundLayout(frameOf(canvasElement));
	},
};

export const OpenAtLimit: Story = {
	args: { member: JONAS, open: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Weekly 100%")).toBeVisible();
		await expect(canvas.getByText("860 calls in 30 days")).toBeVisible();
		expectSoundLayout(frameOf(canvasElement));
	},
};

export const SignedOutNoName: Story = {
	args: { member: PRIYA, open: true },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			canvas.getByRole("button", { name: /priya@northwind\.dev/ }),
		).toBeVisible();
		await expect(canvas.getByText("Weekly 0%")).toBeVisible();
	},
};

export const LongNamesNarrow: Story = {
	args: { member: LONG_MEMBER, open: true },
	parameters: { paneWidth: 600 },
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const row = canvas.getByRole("button", { name: /Alexandria/ });
		const name = within(row).getByText(LONG_NAME);
		await expect(name.scrollWidth).toBeGreaterThan(name.clientWidth);
		await expect(within(row).getByText(LONG_EMAIL)).toBeInTheDocument();
		const requests = within(row).getByText("1.3M");
		await expect(requests.scrollWidth).toBeLessThanOrEqual(
			requests.clientWidth,
		);
		await expect(canvas.getByText("5-hour 100%")).toBeVisible();
		expectSoundLayout(frameOf(canvasElement));
	},
};
