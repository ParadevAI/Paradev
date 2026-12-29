import type { Meta, StoryObj } from "@storybook/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UnarchiveButton } from "./UnarchiveButton";

const queryClient = new QueryClient();

const meta = {
	title: "home/UnarchiveButton",
	component: UnarchiveButton,
	decorators: [
		(Story) => (
			<QueryClientProvider client={queryClient}>
				<Story />
			</QueryClientProvider>
		),
	],
	args: { workspaceId: "6f1c2a9e-4b7d-4e15-9a3c-2d8e5f0b7c41" },
} satisfies Meta<typeof UnarchiveButton>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
