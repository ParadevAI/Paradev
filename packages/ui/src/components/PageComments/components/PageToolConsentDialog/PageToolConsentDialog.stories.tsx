import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { PAGE_TITLE } from "../../fixtures";
import { PageToolConsentDialog } from "./PageToolConsentDialog";

/** What a page asks its viewer before it uses one of their plugins. */
const meta = {
	title: "Page comments/Tool consent dialog",
	component: PageToolConsentDialog,
	decorators: [
		(Story) => (
			<div className="min-h-screen bg-background">
				<Story />
			</div>
		),
	],
	args: {
		pageTitle: PAGE_TITLE,
		prompt: { kind: "grant", pluginLabel: "Linear" },
		onAnswer: fn(),
		armDelayMs: 0,
	},
} satisfies Meta<typeof PageToolConsentDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const dialog = async () =>
	within(await within(document.body).findByRole("dialog"));

export const Grant: Story = {};

/** A plugin with no account of the viewer's behind it. */
export const GrantWithoutAccount: Story = {
	args: {
		prompt: { kind: "grant", pluginLabel: "Web search", accountless: true },
	},
};

export const Install: Story = {
	args: { prompt: { kind: "install", pluginLabel: "Sentry" } },
};

export const Connect: Story = {
	args: { prompt: { kind: "connect", pluginLabel: "Notion" } },
};

export const ChooseAccount: Story = {
	args: {
		prompt: {
			kind: "account",
			pluginLabel: "Gmail",
			accounts: [
				{ connectionId: "connection-work", label: "priya@northwind.dev" },
				{
					connectionId: "connection-personal",
					label: "priya.natarajan@gmail.com",
				},
			],
		},
	},
	play: async ({ args }) => {
		const body = await dialog();
		await userEvent.click(
			body.getByRole("radio", { name: "priya.natarajan@gmail.com" }),
		);
		await userEvent.click(
			await body.findByRole("button", { name: "Use this account" }),
		);
		await expect(args.onAnswer).toHaveBeenCalledWith({
			allow: true,
			connectionId: "connection-personal",
		});
	},
};

/** For a moment after it opens, neither button answers, so a click meant for the page cannot allow it. */
export const NotArmedYet: Story = {
	args: { armDelayMs: 3_600_000 },
	play: async () => {
		const body = await dialog();
		await expect(body.getByRole("button", { name: "Allow" })).toBeDisabled();
		await expect(
			body.getByRole("button", { name: "Don't allow" }),
		).toBeDisabled();
	},
};
