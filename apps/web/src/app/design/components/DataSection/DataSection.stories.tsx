import type { Meta, StoryObj } from "@storybook/react-vite";
import { messages as frenchMessages } from "@superset/i18n/messages/fr";
import { I18nProvider } from "@superset/i18n/react";
import { expect, within } from "storybook/test";
import { DataSection } from "./DataSection";

const meta = {
	title: "Design/Data display section",
	component: DataSection,
	decorators: [
		(Story) => (
			<div className="mx-auto max-w-4xl p-6">
				<Story />
			</div>
		),
	],
} satisfies Meta<typeof DataSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByText("fix-auth-redirect", {
				selector: "td",
			}),
		).toBeVisible();
	},
};

export const French: Story = {
	decorators: [
		(Story) => (
			<I18nProvider locale="fr" initialMessages={frenchMessages}>
				<Story />
			</I18nProvider>
		),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(canvas.getByText("En cours")).toBeVisible();
		await expect(canvas.queryByText("Running")).not.toBeInTheDocument();
	},
};
