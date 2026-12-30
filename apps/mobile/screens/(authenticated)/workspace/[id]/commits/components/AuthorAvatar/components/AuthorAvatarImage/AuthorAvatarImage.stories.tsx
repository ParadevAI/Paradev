import type { Meta, StoryObj } from "@storybook/react-native";
import { PERSON_PHOTO } from "@/.rnstorybook/fixtures/images";
import { AuthorAvatarImage } from "./AuthorAvatarImage";

const meta = {
	title: "workspace/AuthorAvatarImage",
	component: AuthorAvatarImage,
	args: { name: "Maya Chen", url: null, size: 36 },
} satisfies Meta<typeof AuthorAvatarImage>;

export default meta;

type Story = StoryObj<typeof meta>;

/** No photo: the first letter of the name. */
export const Initial: Story = {};

export const Photo: Story = { args: { url: PERSON_PHOTO } };

/** The photo did not load. */
export const BrokenPhoto: Story = { args: { url: "file:///missing.png" } };

export const NoName: Story = { args: { name: "" } };
