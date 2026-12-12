import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryCloudTrpcProvider } from "renderer/lib/storybook/StoryCloudTrpcProvider";
import { expect, within } from "storybook/test";
import { TeamsSettings } from "./TeamsSettings";

function team(index: number, name: string) {
	return {
		id: `team-${index}`,
		name,
		slug: name.toLowerCase().replace(/\W+/g, "-"),
		taskKey: null,
		createdAt: new Date(`2026-0${(index % 9) + 1}-14T10:00:00.000Z`),
		members: [],
	};
}

const LONG_NAME =
	"Platform Infrastructure, Developer Experience and Release Engineering (EMEA and APAC on-call rotation)";

function withTeams(answer: () => unknown) {
	return (Story: () => React.ReactNode) => (
		<StoryCloudTrpcProvider answers={{ "organization.listTeams": answer }}>
			<Story />
		</StoryCloudTrpcProvider>
	);
}

const meta = {
	component: TeamsSettings,
} satisfies Meta<typeof TeamsSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Typical: Story = {
	decorators: [
		withTeams(() => [
			team(3, "Mobile"),
			team(1, "Engineering"),
			team(2, "Design"),
		]),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await canvas.findByText("Engineering");
		const names = canvas
			.getAllByRole("row")
			.slice(1)
			.map((row) => row.querySelector("td")?.textContent);
		await expect(names).toEqual(["Engineering", "Design", "Mobile"]);
	},
};

export const Empty: Story = {
	decorators: [withTeams(() => [])],
	play: async ({ canvasElement }) => {
		await expect(
			await within(canvasElement).findByText("No teams yet"),
		).toBeVisible();
	},
};

export const Loading: Story = {
	play: async ({ canvasElement }) => {
		await expect(within(canvasElement).queryByText("No teams yet")).toBeNull();
	},
};

export const LoadFailed: Story = {
	decorators: [
		withTeams(() => {
			throw new Error("Network request failed");
		}),
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		await expect(
			await canvas.findByText("Could not load teams."),
		).toBeVisible();
		await expect(canvas.queryByText("No teams yet")).toBeNull();
	},
};

export const LongNamesNarrow: Story = {
	decorators: [
		withTeams(() => [
			team(1, LONG_NAME),
			...Array.from({ length: 24 }, (_, index) =>
				team(index + 2, `Squad ${index + 2}`),
			),
		]),
		(Story) => <div className="w-[480px]">{Story()}</div>,
	],
	play: async ({ canvasElement }) => {
		const canvas = within(canvasElement);
		const name = await canvas.findByText(LONG_NAME);
		const table = name.closest("table");
		if (!table?.parentElement) throw new Error("Expected the table");
		await expect(table.parentElement.scrollWidth).toBeLessThanOrEqual(
			table.parentElement.clientWidth,
		);
		const button = canvas.getByRole("button", { name: /New team|Create team/ });
		await expect(button.scrollWidth).toBeLessThanOrEqual(button.clientWidth);
	},
};
