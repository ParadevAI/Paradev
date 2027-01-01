import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import { PERSON_PHOTO, SCREENSHOT_IMAGE } from "@/.rnstorybook/fixtures/images";
import type { ComposerAttachment } from "../../Composer.types";
import { ComposerAttachmentTray } from "./ComposerAttachmentTray";

const DOCUMENTS = "file:///var/mobile/Containers/Data/Application/Documents";

const FILES: ComposerAttachment[] = [
	{
		id: "a1",
		kind: "file",
		uri: `${DOCUMENTS}/release-checklist.pdf`,
		name: "release-checklist.pdf",
	},
	{
		id: "a2",
		kind: "file",
		uri: `${DOCUMENTS}/host-service-crash.log`,
		name: "host-service-crash.log",
	},
	{
		id: "a3",
		kind: "file",
		uri: `${DOCUMENTS}/schema.sql`,
		name: "schema.sql",
	},
];

const meta = {
	title: "modules/ComposerAttachmentTray",
	component: ComposerAttachmentTray,
	parameters: { fullBleed: true },
	args: {
		attachments: FILES,
		onPress: action("press"),
		onRemove: action("remove"),
	},
} satisfies Meta<typeof ComposerAttachmentTray>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Files: Story = {};

export const Uploading: Story = {
	args: {
		attachments: [
			{ ...FILES[0], progress: 0.42 },
			{ ...FILES[1], progress: 0 },
			FILES[2],
		],
	},
};

/** A failed upload stays in the tray; sending retries it. */
export const Failed: Story = {
	args: { attachments: [{ ...FILES[0], failed: true }, FILES[1]] },
};

export const LongFileName: Story = {
	args: {
		attachments: [
			{
				id: "a4",
				kind: "file",
				uri: `${DOCUMENTS}/2026-12-04-cloud-workspace-sleep-state-machine-review.md`,
				name: "2026-12-04-cloud-workspace-sleep-state-machine-review.md",
			},
		],
	},
};

/** Images draw themselves; an uploading one dims under its progress. */
export const Images: Story = {
	args: {
		attachments: [
			{ id: "i1", kind: "image", uri: SCREENSHOT_IMAGE },
			{
				id: "i2",
				kind: "image",
				uri: PERSON_PHOTO,
				progress: 0.7,
			},
			FILES[0],
		],
	},
};

export const FailedImage: Story = {
	args: {
		attachments: [
			{ id: "i1", kind: "image", uri: SCREENSHOT_IMAGE, failed: true },
			{ id: "i2", kind: "image", uri: PERSON_PHOTO },
		],
	},
};

/** More attachments than fit: the tray scrolls. */
export const Overflowing: Story = {
	args: {
		attachments: [
			{ id: "i1", kind: "image", uri: SCREENSHOT_IMAGE },
			{ id: "i2", kind: "image", uri: PERSON_PHOTO },
			...FILES,
		],
	},
};
