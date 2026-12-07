import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, waitFor, within } from "storybook/test";
import {
	NavigationMenu,
	NavigationMenuContent,
	NavigationMenuIndicator,
	NavigationMenuItem,
	NavigationMenuLink,
	NavigationMenuList,
	NavigationMenuTrigger,
	navigationMenuTriggerStyle,
} from "./navigation-menu";

const products = [
	{
		title: "Workspaces",
		description: "An isolated checkout for each agent, local or in the cloud.",
	},
	{
		title: "Automations",
		description: "Run an agent on a schedule or when a pull request opens.",
	},
	{
		title: "Tasks",
		description: "Hand a ticket to an agent and review the result.",
	},
	{
		title: "Mobile",
		description: "Check on your agents and reply from your phone.",
	},
];

const resources = ["Documentation", "Changelog", "Community", "Status"];

function ProductsItem() {
	return (
		<NavigationMenuItem value="product">
			<NavigationMenuTrigger>Product</NavigationMenuTrigger>
			<NavigationMenuContent>
				<ul className="grid w-[480px] grid-cols-2 gap-1">
					{products.map((product) => (
						<li key={product.title}>
							<NavigationMenuLink href="#">
								<span className="font-medium">{product.title}</span>
								<span className="text-muted-foreground">
									{product.description}
								</span>
							</NavigationMenuLink>
						</li>
					))}
				</ul>
			</NavigationMenuContent>
		</NavigationMenuItem>
	);
}

function ResourcesItem() {
	return (
		<NavigationMenuItem value="resources">
			<NavigationMenuTrigger>Resources</NavigationMenuTrigger>
			<NavigationMenuContent>
				<ul className="grid w-48 gap-1">
					{resources.map((resource) => (
						<li key={resource}>
							<NavigationMenuLink href="#">{resource}</NavigationMenuLink>
						</li>
					))}
				</ul>
			</NavigationMenuContent>
		</NavigationMenuItem>
	);
}

function PricingItem({ active = false }: { active?: boolean }) {
	return (
		<NavigationMenuItem>
			<NavigationMenuLink
				href="#"
				active={active}
				className={navigationMenuTriggerStyle()}
			>
				Pricing
			</NavigationMenuLink>
		</NavigationMenuItem>
	);
}

const meta = {
	title: "UI/NavigationMenu",
	component: NavigationMenu,
	args: { onValueChange: fn() },
	decorators: [
		(Story) => (
			<div className="h-[360px] bg-background p-8 text-foreground">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<NavigationMenu {...args}>
			<NavigationMenuList>
				<ProductsItem />
				<ResourcesItem />
				<PricingItem />
			</NavigationMenuList>
		</NavigationMenu>
	),
} satisfies Meta<typeof NavigationMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

const contentIsOpen =
	(linkName: RegExp): Story["play"] =>
	async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("link", { name: linkName }),
			).toBeVisible(),
		);
	};

export const Closed: Story = {};

export const Open: Story = {
	args: { defaultValue: "product" },
	play: contentIsOpen(/Workspaces/),
};

export const OpenWithoutViewport: Story = {
	args: { defaultValue: "resources", viewport: false },
	play: contentIsOpen(/Changelog/),
};

export const OpenWithIndicator: Story = {
	args: { defaultValue: "product" },
	render: (args) => (
		<NavigationMenu {...args}>
			<NavigationMenuList>
				<ProductsItem />
				<ResourcesItem />
				<PricingItem />
				<NavigationMenuIndicator />
			</NavigationMenuList>
		</NavigationMenu>
	),
	play: contentIsOpen(/Workspaces/),
};

export const ActiveLink: Story = {
	render: (args) => (
		<NavigationMenu {...args}>
			<NavigationMenuList>
				<ProductsItem />
				<ResourcesItem />
				<PricingItem active />
			</NavigationMenuList>
		</NavigationMenu>
	),
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const active = canvas.getByRole("link", { name: "Pricing" });
		const inactive = canvas.getByRole("button", { name: "Resources" });
		await expect(getComputedStyle(active).backgroundColor).not.toBe(
			getComputedStyle(inactive).backgroundColor,
		);
	},
};

export const Vertical: Story = {
	args: { orientation: "vertical", viewport: false },
	render: (args) => (
		<NavigationMenu {...args}>
			<NavigationMenuList className="flex-col items-start">
				<ProductsItem />
				<ResourcesItem />
				<PricingItem />
			</NavigationMenuList>
		</NavigationMenu>
	),
};
