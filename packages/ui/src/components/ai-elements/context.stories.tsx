import type { Meta, StoryObj } from "@storybook/react-vite";
import { getLocaleMessages } from "@superset/i18n";
import { I18nProvider } from "@superset/i18n/react";
import type { ComponentProps } from "react";
import { expect, waitFor, within } from "storybook/test";
import {
	Context,
	ContextCacheUsage,
	ContextContent,
	ContextContentBody,
	ContextContentFooter,
	ContextContentHeader,
	ContextInputUsage,
	ContextOutputUsage,
	ContextReasoningUsage,
	ContextTrigger,
} from "./context";

type Usage = NonNullable<ComponentProps<typeof Context>["usage"]>;

function usage(
	inputTokens: number,
	outputTokens: number,
	reasoningTokens: number,
	cachedInputTokens: number,
) {
	return {
		inputTokens,
		outputTokens,
		reasoningTokens,
		cachedInputTokens,
		totalTokens: inputTokens + outputTokens,
	} as Usage;
}

const meta = {
	title: "AI Elements/Context",
	component: Context,
	args: {
		maxTokens: 200_000,
		usedTokens: 64_000,
		modelId: "openai:gpt-4o",
		usage: usage(44_000, 12_000, 8_000, 16_000),
	},
	decorators: [
		(Story) => (
			<div className="min-h-80 bg-background p-8 text-sm text-foreground">
				<Story />
			</div>
		),
	],
	render: (args) => (
		<Context {...args}>
			<ContextTrigger />
			<ContextContent align="start">
				<ContextContentHeader />
				<ContextContentBody className="space-y-2">
					<ContextInputUsage />
					<ContextOutputUsage />
					<ContextReasoningUsage />
					<ContextCacheUsage />
				</ContextContentBody>
				<ContextContentFooter />
			</ContextContent>
		</Context>
	),
} satisfies Meta<typeof Context>;

export default meta;
type Story = StoryObj<typeof meta>;

const cardIsOpen: Story["play"] = async () => {
	await waitFor(() =>
		expect(within(document.body).getByText("Total cost")).toBeVisible(),
	);
};

export const Trigger: Story = {};

export const Open: Story = {
	args: { open: true },
};

export const NearlyFull: Story = {
	args: {
		open: true,
		usedTokens: 188_500,
		usage: usage(171_000, 17_500, 9_200, 148_000),
	},
};

export const Empty: Story = {
	args: {
		open: true,
		usedTokens: 0,
		usage: undefined,
	},
	play: async (context) => {
		await cardIsOpen(context);
		const card = document.querySelector("[data-slot=hover-card-content]");
		for (const section of card?.children ?? []) {
			if (getComputedStyle(section).display !== "none") {
				await expect(section.textContent).not.toBe("");
			}
		}
	},
};

export const UnknownModel: Story = {
	args: {
		open: true,
		modelId: undefined,
	},
	play: async (context) => {
		await cardIsOpen(context);
		const card = within(document.body);
		await expect(card.getByText("—")).toBeVisible();
		await expect(card.queryByText(/\$/)).toBeNull();
	},
};

export const LargeWindow: Story = {
	args: {
		open: true,
		maxTokens: 1_000_000,
		usedTokens: 412_300,
		usage: usage(380_000, 32_300, 21_000, 301_000),
	},
};

export const RequestLocaleProvider: Story = {
	args: { open: true },
	loaders: [async () => ({ messages: await getLocaleMessages("fr") })],
	decorators: [
		(Story, { loaded }) => (
			<I18nProvider locale="fr" initialMessages={loaded.messages}>
				<Story />
			</I18nProvider>
		),
	],
	play: async () => {
		await expect(
			await within(document.body).findByRole("progressbar"),
		).toHaveAccessibleName("Fenêtre de contexte");
	},
};
