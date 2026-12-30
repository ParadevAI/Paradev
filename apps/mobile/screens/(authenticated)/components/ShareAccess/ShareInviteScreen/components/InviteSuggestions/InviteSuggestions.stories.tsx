import type { Meta, StoryObj } from "@storybook/react-native";
import {
	type InviteNewMode,
	inviteSuggestions,
	type StagedPick,
} from "@superset/shared/sharing";
import { action } from "storybook/actions";
import { DIEGO, MAYA, PAGE_ROLES } from "../../../fixtures";
import { InviteSuggestions } from "./InviteSuggestions";

const suggestions = (
	query: string,
	staged: StagedPick[] = [],
	inviteNew: InviteNewMode = "allowed",
	domains: string[] = [],
) =>
	inviteSuggestions({
		query,
		directory: {
			members: [MAYA, DIEGO],
			teams: [
				{
					teamId: "team_platform",
					name: "Platform",
					memberIds: [MAYA.userId, DIEGO.userId],
				},
			],
			domains,
		},
		grantees: [],
		staged,
		ownerId: null,
		inviteNew,
	});

const meta = {
	title: "shared/InviteSuggestions",
	component: InviteSuggestions,
	parameters: { ownsScroll: true },
	args: {
		items: suggestions(""),
		load: { state: "ready", retry: action("retry") },
		searching: false,
		organizationName: "Northwind",
		roles: PAGE_ROLES,
		roleOf: () => "view",
		showInvalidError: false,
		onToggle: action("toggle"),
		onPickRole: action("pick role"),
		onInvalidPress: action("press invalid email"),
	},
} satisfies Meta<typeof InviteSuggestions>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Suggested: Story = {};

/** Each pick shows its role menu before the filled tick. */
export const Picked: Story = {
	args: { items: suggestions("", [{ kind: "user", person: DIEGO }]) },
};

export const Loading: Story = {
	args: { load: { state: "pending", retry: action("retry") } },
};

/** The members could not be read, so a search cannot say that no one matches. */
export const Failed: Story = {
	args: {
		items: suggestions("zz"),
		load: { state: "failed", retry: action("retry") },
		searching: true,
	},
};

export const NoMatch: Story = {
	args: { items: suggestions("zz"), searching: true },
};

export const NewEmail: Story = {
	args: { items: suggestions("priya.raman@contractor.io"), searching: true },
};

export const InvalidEmail: Story = {
	args: {
		items: suggestions("priya.raman@"),
		searching: true,
		showInvalidError: true,
	},
};

/** The organization's domains complete what is typed. */
export const CompletedDomain: Story = {
	args: {
		items: suggestions("priya", [], "allowed", ["northwind.dev"]),
		searching: true,
	},
};

/** Only admins can invite people from outside the organization. */
export const AdminsOnly: Story = {
	args: {
		items: suggestions("priya.raman@contractor.io", [], "admins-only"),
		searching: true,
	},
};
