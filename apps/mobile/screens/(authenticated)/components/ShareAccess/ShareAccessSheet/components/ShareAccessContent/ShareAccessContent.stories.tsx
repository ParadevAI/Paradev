import type { Meta, StoryObj } from "@storybook/react-native";
import { action } from "storybook/actions";
import {
	DIEGO,
	generalAccess,
	INVITATION,
	MAYA,
	MEMBER,
	PAGE_ROLES,
	TEAM,
} from "../../../fixtures";
import { ShareAccessContent } from "./ShareAccessContent";

const meta = {
	title: "shared/ShareAccessContent",
	component: ShareAccessContent,
	parameters: { ownsScroll: true },
	args: {
		linkUrl: "https://app.paradev.com/p/retention-review",
		owner: MAYA,
		load: { state: "ready", retry: action("retry") },
		currentUserId: MAYA.userId,
		grantees: [MEMBER, TEAM, INVITATION],
		canManage: true,
		readOnlyNote: "Only Maya can change who has access.",
		roles: PAGE_ROLES,
		general: generalAccess("org", "comment"),
		onInvite: action("invite"),
		onOpenGeneral: action("open general access"),
		onOpenGrantee: action("open grantee"),
	},
} satisfies Meta<typeof ShareAccessContent>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Who has access is pending, and there is no link to copy yet. */
export const Loading: Story = {
	args: {
		load: { state: "pending", retry: action("retry") },
		owner: null,
		grantees: [],
		linkUrl: null,
		general: generalAccess("just_me"),
	},
};

/** A workspace's link is known even when who has access could not be read. */
export const Failed: Story = {
	args: {
		load: { state: "failed", retry: action("retry") },
		owner: null,
		grantees: [],
		canManage: false,
		general: generalAccess("just_me"),
	},
};

export const NobodyAdded: Story = {
	args: { grantees: [], general: generalAccess("just_me") },
};

export const ReadOnly: Story = {
	args: { canManage: false, currentUserId: DIEGO.userId },
};

export const OwnerGone: Story = { args: { owner: null } };

/** Past its share of the screen, the people list scrolls on its own. */
export const ManyPeople: Story = {
	args: {
		grantees: Array.from({ length: 14 }, (_, index) => ({
			...MEMBER,
			userId: `user_${index}`,
			name: `Diego Alvarez ${index + 1}`,
		})),
	},
};
