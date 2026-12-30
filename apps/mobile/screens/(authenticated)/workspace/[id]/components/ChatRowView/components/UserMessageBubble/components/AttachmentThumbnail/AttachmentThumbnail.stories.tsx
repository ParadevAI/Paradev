import type { Meta, StoryObj } from "@storybook/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SCREENSHOT_IMAGE } from "@/.rnstorybook/fixtures/images";
import { AttachmentThumbnail } from "./AttachmentThumbnail";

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
queryClient.setQueryData(
	["attachment-file", HOST_URL, "ready"],
	SCREENSHOT_IMAGE,
);
void queryClient.prefetchQuery({
	queryKey: ["attachment-file", HOST_URL, "loading"],
	queryFn: () => new Promise<string>(() => {}),
});

const meta = {
	title: "workspace/AttachmentThumbnail",
	component: AttachmentThumbnail,
	decorators: [
		(Story) => (
			<QueryClientProvider client={queryClient}>
				<Story />
			</QueryClientProvider>
		),
	],
	args: {
		source: { attachmentId: "ready" },
		hostUrl: HOST_URL,
		name: "home-list.png",
		mediaType: "image/png",
	},
} satisfies Meta<typeof AttachmentThumbnail>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = { args: { source: { attachmentId: "loading" } } };

/** No host to read it from: a file card. */
export const Unavailable: Story = { args: { hostUrl: undefined } };
