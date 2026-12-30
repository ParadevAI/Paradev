import type { Meta, StoryObj } from "@storybook/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AttachmentFileCard } from "./AttachmentFileCard";

const HOST_URL = "http://localhost:4879";

const queryClient = new QueryClient({
	defaultOptions: {
		queries: {
			gcTime: Number.POSITIVE_INFINITY,
			staleTime: Number.POSITIVE_INFINITY,
			retry: false,
		},
	},
});
void queryClient.prefetchQuery({
	queryKey: ["attachment-file", HOST_URL, "loading"],
	queryFn: () => new Promise<string>(() => {}),
});

const meta = {
	title: "workspace/AttachmentFileCard",
	component: AttachmentFileCard,
	decorators: [
		(Story) => (
			<QueryClientProvider client={queryClient}>
				<Story />
			</QueryClientProvider>
		),
	],
	args: {
		source: { attachmentId: "loading" },
		hostUrl: HOST_URL,
		name: "release-checklist.pdf",
		mediaType: "application/pdf",
	},
} satisfies Meta<typeof AttachmentFileCard>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The file is on its way: the card shows and cannot open yet. */
export const Loading: Story = {};

export const LongName: Story = {
	args: { name: "cloud-workspace-lifecycle-review-2026-11.pdf" },
};
