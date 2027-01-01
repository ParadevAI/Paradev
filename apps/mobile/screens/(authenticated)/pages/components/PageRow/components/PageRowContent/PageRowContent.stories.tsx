import type { Meta, StoryObj } from "@storybook/react-native";
import type { ComponentProps } from "react";
import { View } from "react-native";
import { action } from "storybook/actions";
import { PAGE_THUMBNAIL_IMAGE } from "@/.rnstorybook/fixtures/images";
import { PageRowContent } from "./PageRowContent";

const PAGE: ComponentProps<typeof PageRowContent>["page"] = {
	title: "Retention review",
	slug: "retention-review-4f1c",
	visibility: "org",
	thumbnailUrl: null,
	ownerName: "Maya Chen",
	createdAt: new Date("2026-12-01T09:00:00Z"),
	updatedAt: new Date("2026-12-07T12:00:00Z"),
};

const meta = {
	title: "pages/PageRowContent",
	component: PageRowContent,
	parameters: { fullBleed: true },
	render: (args) => (
		<View className="px-4">
			<PageRowContent {...args} />
		</View>
	),
	args: { page: PAGE, onPress: action("open") },
} satisfies Meta<typeof PageRowContent>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Row: Story = {};

export const WithThumbnail: Story = {
	args: { page: { ...PAGE, thumbnailUrl: PAGE_THUMBNAIL_IMAGE } },
};

export const Card: Story = {
	args: {
		page: { ...PAGE, thumbnailUrl: PAGE_THUMBNAIL_IMAGE },
		variant: "card",
	},
};

export const CardWithoutThumbnail: Story = { args: { variant: "card" } };

export const Private: Story = {
	args: { page: { ...PAGE, visibility: "just_me" } },
};

export const Public: Story = {
	args: { page: { ...PAGE, visibility: "everyone" } },
};

/** Only the date. */
export const WithoutOwner: Story = {
	args: { page: { ...PAGE, ownerName: null } },
};

export const LongTitle: Story = {
	args: {
		page: {
			...PAGE,
			title: "How cloud workspace retention changes for every plan in January",
			ownerName: "Alexandra Konstantinopoulou-Williamson",
		},
	},
};
