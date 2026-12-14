import type { Meta, StoryObj } from "@storybook/react-native";
import { View } from "react-native";
import { action } from "storybook/actions";
import { PAGE_THUMBNAIL_IMAGE } from "@/.rnstorybook/fixtures/images";
import type { PageVersion } from "../../../hooks/usePageSharing";
import { SharedVersionRow } from "./SharedVersionRow";

function version(
	number: number,
	label: string | null,
	createdAt: string,
): PageVersion {
	return {
		version: number,
		label,
		contentType: "text/html",
		sizeBytes: 48_213,
		sha256: `sha-${number}`,
		createdAt: new Date(createdAt),
		createdByUserId: "user-kiet",
		thumbnailUrl: PAGE_THUMBNAIL_IMAGE,
	};
}

const VERSIONS: PageVersion[] = [
	version(3, "Pricing table update", "2026-11-30T09:12:00Z"),
	version(2, null, "2026-11-24T16:40:00Z"),
	version(1, "First draft", "2026-11-20T11:05:00Z"),
];

const meta = {
	title: "pages/SharedVersionRow",
	component: SharedVersionRow,
	parameters: { fullBleed: true },
	args: {
		sharedVersion: null,
		latestVersion: 3,
		versions: VERSIONS,
		canManage: true,
		onChange: action("change shared version"),
	},
	render: (args) => (
		<View className="px-4">
			<SharedVersionRow {...args} />
		</View>
	),
} satisfies Meta<typeof SharedVersionRow>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Viewers follow each new version. */
export const FollowsLatest: Story = {};

/** Viewers stay on an older version. */
export const PinnedToVersion: Story = { args: { sharedVersion: 2 } };

/** Someone who cannot manage sharing sees the value, not a menu. */
export const ReadOnly: Story = { args: { canManage: false, sharedVersion: 2 } };

/** Nothing published yet. */
export const NoVersions: Story = {
	args: { latestVersion: null, versions: [] },
};
