import type { Meta, StoryObj } from "@storybook/react-vite";
import { FaGithub } from "react-icons/fa";
import { SiLinear, SiSentry } from "react-icons/si";
import {
	expect,
	fireEvent,
	fn,
	userEvent,
	waitFor,
	within,
} from "storybook/test";
import { IntegrationCard } from "./IntegrationCard";

const meta = {
	title: "Integrations/Integration card",
	component: IntegrationCard,
	args: {
		id: "linear",
		name: "Linear",
		description: "Sync issues both ways and start agents from Linear tasks.",
		category: "Project management",
		icon: <SiLinear className="size-8" />,
		accentColor: "#5E6AD2",
	},
	decorators: [
		(Story) => (
			<div className="w-80 p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof IntegrationCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByRole("link")).toHaveAttribute(
			"href",
			"/integrations/linear",
		);
		await expect(canvas.getByText("Linear")).toBeVisible();
	},
};

export const Hovered: Story = {
	args: {
		id: "github",
		name: "GitHub",
		description: "Track pull requests and run agents on new reviews.",
		category: "Source control",
		icon: <FaGithub className="size-8" />,
		accentColor: "#238636",
	},
	play: async ({ canvasElement }) => {
		const link = within(canvasElement).getByRole("link");
		await userEvent.hover(link.firstElementChild as HTMLElement);
		await expect(link).toHaveAttribute("href", "/integrations/github");
	},
};

export const KeyboardFocus: Story = {
	play: async ({ canvasElement }) => {
		const link = within(canvasElement).getByRole("link");
		await userEvent.tab();
		await expect(link).toHaveFocus();
		const spotlight = link.firstElementChild?.firstElementChild as HTMLElement;
		await waitFor(() => expect(getComputedStyle(spotlight).opacity).toBe("1"));
	},
};

export const KeyboardFocusAfterHover: Story = {
	play: async ({ canvasElement }) => {
		const link = within(canvasElement).getByRole("link");
		const card = link.firstElementChild as HTMLElement;
		const box = card.getBoundingClientRect();
		fireEvent.mouseMove(card, { clientX: box.left + 6, clientY: box.top + 6 });
		fireEvent.mouseOut(card, { relatedTarget: document.body });
		await userEvent.tab();
		await expect(link).toHaveFocus();
		const spotlight = getComputedStyle(card.firstElementChild as HTMLElement);
		await expect(spotlight.getPropertyValue("--mouse-x").trim()).toBe("50%");
		await expect(spotlight.getPropertyValue("--mouse-y").trim()).toBe("50%");
	},
};

export const PointerOverFocusedCard: Story = {
	play: async ({ canvasElement }) => {
		const link = within(canvasElement).getByRole("link");
		const card = link.firstElementChild as HTMLElement;
		await userEvent.tab();
		await expect(link).toHaveFocus();
		const box = card.getBoundingClientRect();
		fireEvent.mouseMove(card, {
			clientX: box.left + 20,
			clientY: box.top + 30,
		});
		const spotlight = card.firstElementChild as HTMLElement;
		await waitFor(() =>
			expect(
				getComputedStyle(spotlight).getPropertyValue("--mouse-x").trim(),
			).toBe("20px"),
		);
		await expect(
			getComputedStyle(spotlight).getPropertyValue("--mouse-y").trim(),
		).toBe("30px");
	},
};

export const ComingSoon: Story = {
	args: {
		id: "sentry",
		name: "Sentry",
		description: "Start an agent when a new issue is created in Sentry.",
		category: "Monitoring",
		icon: <SiSentry className="size-8" />,
		accentColor: "#362D59",
		disabled: true,
	},
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("Coming Soon")).toBeVisible();
		await expect(canvas.queryByRole("link")).toBeNull();
	},
};

export const AsButton: Story = {
	args: { onClick: fn() },
	play: async ({ args, canvasElement }) => {
		await userEvent.click(within(canvasElement).getByRole("button"));
		await expect(args.onClick).toHaveBeenCalledOnce();
	},
};

export const LongDescription: Story = {
	args: {
		description:
			"Sync issues both ways, start agents from Linear tasks, post progress back as comments, and close issues when the pull request merges.",
	},
	play: async ({ canvasElement }) => {
		const description = within(canvasElement).getByText(
			/close issues when the pull request/,
		);
		const card = description.parentElement?.getBoundingClientRect();
		await expect(
			description.getBoundingClientRect().bottom,
		).toBeLessThanOrEqual(card?.bottom ?? 0);
		await expect(description.scrollHeight).toBeLessThanOrEqual(
			description.clientHeight,
		);
	},
};
