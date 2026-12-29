import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryRouter } from "renderer/lib/storybook/StoryRouter";
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";
import { TeamComparison } from "./TeamComparison";

function textCenter(element: HTMLElement) {
	const range = document.createRange();
	range.selectNodeContents(element);
	const box = range.getBoundingClientRect();
	return box.y + box.height / 2;
}

const meta = {
	component: TeamComparison,
	args: {
		benefit: { kind: "usage", fraction: 0.85, gbHours: 1200 },
		onCompare: fn(),
		onDismiss: fn(),
	},
	decorators: [
		(Story) => (
			<div className="mx-auto flex max-w-[592px] justify-center pt-20">
				<StoryRouter>
					<Story />
				</StoryRouter>
			</div>
		),
	],
} satisfies Meta<typeof TeamComparison>;

export default meta;
type Story = StoryObj<typeof meta>;

export const NearAllowance: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText(/15% of Pro/)).toBeVisible();
		const link = canvas.getByRole("link", { name: /Compare Team/ });
		const label = canvas.getByText(/15% of Pro/);
		await expect(Math.abs(textCenter(label) - textCenter(link))).toBeLessThan(
			1,
		);
		await expect(link).toHaveAttribute(
			"href",
			"/settings/billing/plans?highlight=team",
		);
		await userEvent.hover(link);
		await expect(await screen.findByRole("tooltip")).toHaveTextContent(
			"1,200 GB-hours",
		);
		await userEvent.click(link);
		await expect(args.onCompare).toHaveBeenCalledOnce();
	},
};
export const AtAllowance: Story = {
	args: { benefit: { kind: "usage", fraction: 1, gbHours: 1200 } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/allowance is used up/),
		).toBeVisible();
	},
};
export const EnvironmentLimit: Story = {
	args: { benefit: { kind: "environments", count: 5 } },
};

export const PlanPill: Story = {
	args: { benefit: { kind: "new_workspace" } },
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Pro plan")).toBeVisible();
		await userEvent.click(canvas.getByRole("link", { name: /Compare Team/ }));
		await expect(args.onCompare).toHaveBeenCalledOnce();
	},
};

export const DismissUsage: Story = {
	play: async ({ canvasElement, args }) => {
		const canvas = within(canvasElement);
		await userEvent.click(canvas.getByRole("button", { name: "Dismiss" }));
		await expect(args.onDismiss).toHaveBeenCalledOnce();
		await expect(args.onCompare).not.toHaveBeenCalled();
	},
};

export const PerSeatLimit: Story = {
	args: { benefit: { kind: "environments", count: 10, perSeat: true } },
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText(/10 environments per seat/),
		).toBeVisible();
	},
};

export const InitiallyHidden: Story = {
	args: { onShown: fn() },
	decorators: [
		(Story) => (
			<details>
				<summary>Cloud usage</summary>
				<Story />
			</details>
		),
	],
	play: async ({ canvasElement, args }) => {
		const toggle = within(canvasElement).getByText("Cloud usage");
		await expect(args.onShown).not.toHaveBeenCalled();
		await userEvent.click(toggle);
		await waitFor(() => expect(args.onShown).toHaveBeenCalledOnce());
	},
};
