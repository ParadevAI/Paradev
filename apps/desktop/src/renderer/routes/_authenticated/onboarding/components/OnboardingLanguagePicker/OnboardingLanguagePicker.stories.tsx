import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryElectronTrpcProvider } from "renderer/lib/storybook/StoryElectronTrpcProvider";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { OnboardingLanguagePicker } from "./OnboardingLanguagePicker";

const meta = {
	component: OnboardingLanguagePicker,
} satisfies Meta<typeof OnboardingLanguagePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SystemLanguage: Story = {
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{ "settings.getLanguage": () => null }}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).getByRole("combobox", {
				name: "App display language",
			}),
		).toHaveTextContent("Auto (system)");
	},
};

export const Open: Story = {
	play: async ({ canvasElement }) => {
		await userEvent.click(
			within(canvasElement).getByRole("combobox", {
				name: "App display language",
			}),
		);
		const body = within(document.body);
		await waitFor(() => expect(body.getByRole("listbox")).toBeVisible());
		await expect(
			body.getByRole("option", { name: "Auto (system)" }),
		).toHaveAttribute("data-state", "checked");
		await expect(body.getByRole("option", { name: "English" })).toBeVisible();
	},
};

export const ChosenLanguage: Story = {
	decorators: [
		(Story) => (
			<StoryElectronTrpcProvider
				answers={{ "settings.getLanguage": () => "ja" }}
			>
				<Story />
			</StoryElectronTrpcProvider>
		),
	],
	play: async ({ canvasElement }) => {
		await waitFor(() =>
			expect(
				within(canvasElement).getByRole("combobox", {
					name: "App display language",
				}),
			).toHaveTextContent("日本語"),
		);
	},
};
