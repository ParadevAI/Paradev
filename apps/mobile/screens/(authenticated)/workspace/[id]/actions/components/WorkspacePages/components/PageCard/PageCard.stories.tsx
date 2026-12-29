import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { PAGE_THUMBNAIL_IMAGE } from "@/.rnstorybook/fixtures/images";
import { PageCard } from "./PageCard";

const meta = {
	title: "workspace/PageCard",
	component: PageCard,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<PageCard {...args} />
		</View>
	),
	args: {
		page: {
			title: "Retention review",
			slug: "retention-review-4f1c",
			thumbnailUrl: PAGE_THUMBNAIL_IMAGE,
		},
		onPress: action("open"),
	},
} satisfies Meta<typeof PageCard>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const NoThumbnail: Story = {
	args: {
		page: {
			title: "How cloud workspace retention changes in January",
			slug: "retention-changes-9b2e",
			thumbnailUrl: null,
		},
	},
};
