import type { RouterOutputs } from "@superset/trpc";
import type {
	PageHeaderPage,
	PageHeaderVersion,
} from "@superset/ui/page-comments";
import { STORY_ORGANIZATION_ID, STORY_USER_ID } from "@/lib/storybook/fixtures";
import { PAGE_ID, PAGE_TITLE } from "../../fixtures";

const JOINED = new Date("2025-03-02T09:00:00.000Z");
const SHARED = new Date("2026-11-13T10:20:00.000Z");

const person = (id: string, name: string, email: string) => ({
	id,
	name,
	email,
	image: null,
});

const MAYA = person(STORY_USER_ID, "Maya Chen", "maya@northwind.dev");
const DANIEL = person("user_d71e04", "Daniel Okafor", "daniel@northwind.dev");
const PRIYA = person("user_5b93aa", "Priya Natarajan", "priya@northwind.dev");
const SAM = person("user_0c4f7e", "Sam Reyes", "sam@northwind.dev");

export const OWNED_PAGE: PageHeaderPage = {
	id: PAGE_ID,
	title: PAGE_TITLE,
	url: "https://app.paradev.example/page/q4-onboarding-funnel-k3x9",
	visibility: "org",
	createdByUserId: MAYA.id,
	owner: MAYA,
	updatedAt: "2026-11-17T18:05:00.000Z",
	sharedVersion: null,
	latestVersion: 4,
	servedVersion: 4,
	canEdit: true,
};

export const SHARED_PAGE: PageHeaderPage = {
	...OWNED_PAGE,
	createdByUserId: DANIEL.id,
	owner: DANIEL,
	canEdit: false,
};

export const PAGE_VERSIONS: PageHeaderVersion[] = [
	{ version: 4, label: null, createdAt: "2026-11-17T18:05:00.000Z" },
	{
		version: 3,
		label: "Before the checklist numbers",
		createdAt: "2026-11-12T16:40:00.000Z",
	},
	{ version: 2, label: "First draft", createdAt: "2026-11-10T09:12:00.000Z" },
	{ version: 1, label: "Outline", createdAt: "2026-11-09T14:00:00.000Z" },
];

const member = (
	user: ReturnType<typeof person>,
	role: string,
): RouterOutputs["organization"]["listMembers"][number] => ({
	id: `member_${user.id}`,
	role,
	createdAt: JOINED,
	userId: user.id,
	user: { ...user, deletionRequestedAt: null },
});

const MEMBERS = [
	member(MAYA, "owner"),
	member(DANIEL, "member"),
	member(PRIYA, "admin"),
	member(SAM, "member"),
];

const TEAMS: RouterOutputs["organization"]["listTeams"] = [
	{
		id: "team_growth",
		name: "Growth",
		slug: "growth",
		taskKey: "GRO",
		createdAt: JOINED,
		members: [MAYA, PRIYA].map((user) => ({
			id: `team_member_${user.id}`,
			userId: user.id,
			createdAt: JOINED,
		})),
	},
];

export const OWNER_SHARING: RouterOutputs["page"]["sharing"]["get"] = {
	owner: { userId: MAYA.id, name: MAYA.name, email: MAYA.email, image: null },
	grantees: [
		{
			kind: "user",
			userId: PRIYA.id,
			name: PRIYA.name,
			email: PRIYA.email,
			image: null,
			role: "edit",
			sharedAt: SHARED,
		},
		{
			kind: "team",
			teamId: "team_growth",
			name: "Growth",
			memberCount: 2,
			role: "comment",
			sharedAt: SHARED,
		},
		{
			kind: "invitation",
			invitationId: "invite_91ac",
			email: "lena@contoso.com",
			role: "view",
			sharedAt: SHARED,
		},
	],
	canManage: true,
	organizationRole: "comment",
};

export const VIEWER_SHARING: RouterOutputs["page"]["sharing"]["get"] = {
	...OWNER_SHARING,
	owner: {
		userId: DANIEL.id,
		name: DANIEL.name,
		email: DANIEL.email,
		image: null,
	},
	canManage: false,
};

const ORGANIZATIONS = [
	{
		id: STORY_ORGANIZATION_ID,
		name: "Northwind Labs",
		slug: "northwind",
		logo: null,
	},
] as unknown as RouterOutputs["user"]["myOrganizations"];

const ACTIVE_PLAN = {
	organizationId: STORY_ORGANIZATION_ID,
	plan: "pro",
} as unknown as RouterOutputs["billing"]["activePlan"];

export const HEADER_TRPC = {
	"page.sharing.get": OWNER_SHARING,
	"organization.listMembers": MEMBERS,
	"organization.listTeams": TEAMS,
	"user.myOrganizations": ORGANIZATIONS,
	"billing.activePlan": ACTIVE_PLAN,
	"pageComment.list": [],
};
