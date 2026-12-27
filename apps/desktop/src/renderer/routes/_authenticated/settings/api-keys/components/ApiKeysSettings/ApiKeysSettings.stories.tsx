import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { ApiKeysSettings } from "./ApiKeysSettings";

function apiKey(
	index: number,
	name: string | null,
	lastRequest: Date | null = null,
) {
	return {
		id: `key-${index}`,
		name,
		start: `sk_live_${index}a9f`,
		createdAt: new Date(`2026-0${(index % 9) + 1}-03T10:00:00.000Z`),
		lastRequest,
	};
}

const TYPICAL = [
	apiKey(1, "Claude Desktop", new Date("2026-12-10T08:00:00.000Z")),
	apiKey(2, "CI release pipeline"),
	apiKey(3, null),
];

const LONG_NAME =
	"Claude Code on the shared build machine in the Berlin office (do not revoke without asking #platform-infra)";

function withKeys(answer: () => unknown) {
	return (Story: () => React.ReactNode) => (
		<StoryCloudTrpcProvider answers={{ "apiKey.list": answer }}>
			<Story />
		</StoryCloudTrpcProvider>
	);
}

const meta = {
	component: ApiKeysSettings,
} satisfies Meta<typeof ApiKeysSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	decorators: [withKeys(() => TYPICAL)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Created Feb 3, 2026 · Last used Dec 10, 2026"),
		).toBeVisible();
		await expect(
			canvas.getByText("Created Mar 3, 2026 · Last used Never"),
		).toBeVisible();
		await expect(canvas.getByText("Unnamed key")).toBeVisible();
	},
};

export const RevokeFocusedByKeyboard: Story = {
	decorators: [withKeys(() => TYPICAL)],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Claude Desktop");
		const [firstRevoke] = canvas.getAllByRole("button", { name: "Revoke key" });
		canvas.getByRole("button", { name: "Generate key" }).focus();
		await userEvent.tab();
		await expect(firstRevoke).toHaveFocus();
		await waitFor(() =>
			expect(getComputedStyle(firstRevoke).opacity).toBe("1"),
		);
	},
};

export const Empty: Story = {
	decorators: [withKeys(() => [])],
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("No API keys yet."),
		).toBeVisible();
	},
};

export const Loading: Story = {
	play: async ({ canvasElement }) => {
		await expect(
			within(canvasElement).queryByText("No API keys yet."),
		).toBeNull();
	},
};

export const LoadFailed: Story = {
	decorators: [
		withKeys(() => {
			throw new Error("Network request failed");
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Could not load API keys."),
		).toBeVisible();
		await expect(canvas.queryByText("No API keys yet.")).toBeNull();
	},
};

export const LongNamesNarrow: Story = {
	decorators: [
		withKeys(() => [
			apiKey(1, LONG_NAME, new Date("2026-12-10T08:00:00.000Z")),
			...Array.from({ length: 19 }, (_, index) =>
				apiKey(index + 2, `Build agent ${index + 2}`),
			),
		]),
		(Story) => <div className="w-[480px]">{Story()}</div>,
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const name = await canvas.findByText(LONG_NAME);
		await expect(name.scrollWidth).toBeLessThanOrEqual(name.clientWidth);
		await expect(
			canvas.getAllByRole("button", { name: "Revoke key" }),
		).toHaveLength(20);
	},
};
