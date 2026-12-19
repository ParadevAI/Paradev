import type { Decorator } from "@storybook/react-vite";
import { Building2, Globe, Lock } from "lucide-react";
import { createElement } from "react";
import type {
	ShareDirectory,
	ShareGeneralAccess,
	ShareGeneralOption,
	ShareGrantee,
	SharePerson,
	ShareRoleOption,
	ShareTeam,
} from "./types";

export const ORGANIZATION = "Northwind Labs";

const AVATAR_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#2f6f5e"/><circle cx="32" cy="26" r="12" fill="#f3d9b1"/><rect x="12" y="42" width="40" height="28" rx="14" fill="#f3d9b1"/></svg>';
export const AVATAR_IMAGE = `data:image/svg+xml,${encodeURIComponent(AVATAR_SVG)}`;

const LOGO_SVG =
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#1d4ed8"/><path d="M16 46V18l32 28V18" fill="none" stroke="#fff" stroke-width="7"/></svg>';
export const ORGANIZATION_LOGO = `data:image/svg+xml,${encodeURIComponent(LOGO_SVG)}`;

const person = (
	id: string,
	name: string,
	image: string | null = null,
): SharePerson => ({
	userId: `user-${id}`,
	name,
	email: `${id}@northwind.dev`,
	image,
});

export const PRIYA = person("priya", "Priya Natarajan", AVATAR_IMAGE);
export const INES = person("ines", "Ines Duarte");
export const SAM = person("sam", "Sam Reyes");
export const THEO = person("theo", "Theo Okafor");
export const MAYA = person("maya", "Maya Chen");
export const LONG_NAME = person(
	"wilhelmina",
	"Wilhelmina Alexandra Featherstonehaugh-Montgomery",
);

export const MEMBERS: SharePerson[] = [
	PRIYA,
	INES,
	SAM,
	THEO,
	MAYA,
	LONG_NAME,
	person("jonas", "Jonas Lindqvist"),
	person("aiko", "Aiko Tanaka"),
	person("rafael", "Rafael Moreno"),
	person("nadia", "Nadia Rahman"),
];

export const DESIGN: ShareTeam = {
	teamId: "team-design",
	name: "Design",
	memberIds: [INES.userId, MAYA.userId, SAM.userId],
};
export const PLATFORM: ShareTeam = {
	teamId: "team-platform",
	name: "Platform",
	memberIds: [THEO.userId],
};

export const DIRECTORY: ShareDirectory = {
	members: MEMBERS,
	teams: [DESIGN, PLATFORM],
	domains: ["northwind.dev", "gmail.com"],
};

export const ROLES: ShareRoleOption[] = [
	{ id: "view", label: "Can view", description: "Read the page" },
	{
		id: "comment",
		label: "Can comment",
		description: "Read the page and leave comments",
	},
	{
		id: "edit",
		label: "Can edit",
		description: "Publish new versions, rename and share",
	},
];

export const userGrantee = (
	who: SharePerson,
	role: string | null = "comment",
): ShareGrantee => ({ kind: "user", ...who, role });

export const teamGrantee = (
	team: ShareTeam,
	role: string | null = "view",
): ShareGrantee => ({
	kind: "team",
	teamId: team.teamId,
	name: team.name,
	memberCount: team.memberIds.length,
	role,
});

export const inviteGrantee = (
	email: string,
	role: string | null = "view",
): ShareGrantee => ({
	kind: "invitation",
	invitationId: `invite-${email}`,
	email,
	role,
});

export const ONE_GRANTEE: ShareGrantee[] = [userGrantee(INES, "edit")];

export const MANY_GRANTEES: ShareGrantee[] = [
	userGrantee(INES, "edit"),
	userGrantee(SAM, "view"),
	userGrantee(THEO, "comment"),
	userGrantee(MAYA, "view"),
	userGrantee(LONG_NAME, "comment"),
	...MEMBERS.slice(6).map((member) => userGrantee(member, "view")),
	teamGrantee(DESIGN, "comment"),
	teamGrantee(PLATFORM, "view"),
	inviteGrantee("dana.whitfield@contractor-studio.example"),
	inviteGrantee("lee@globex.com", "comment"),
];

const icon = (component: typeof Lock) =>
	createElement(component, { className: "size-3.5 text-muted-foreground" });

export const GENERAL_OPTIONS: ShareGeneralOption[] = [
	{ value: "just_me", label: "Only people invited", icon: icon(Lock) },
	{
		value: "org",
		label: `Anyone in ${ORGANIZATION}`,
		icon: icon(Building2),
		organization: true,
	},
	{ value: "everyone", label: "Anyone with the link", icon: icon(Globe) },
];

export type GeneralValue = "just_me" | "org" | "everyone";

export function generalAccess(
	value: GeneralValue,
	handlers: {
		onChange: ShareGeneralAccess["onChange"];
		onRoleChange: (role: string) => Promise<void>;
	},
	{
		role = "comment",
		confirm,
	}: { role?: string; confirm?: ShareGeneralAccess["confirm"] } = {},
): ShareGeneralAccess {
	return {
		value,
		options: GENERAL_OPTIONS,
		onChange: handlers.onChange,
		confirm,
		role: {
			value: role,
			options: ROLES,
			appliesTo: ["org", "everyone"],
			onChange: handlers.onRoleChange,
		},
	};
}

export const confirmPublic: ShareGeneralAccess["confirm"] = (_from, to) =>
	to === "everyone"
		? {
				title: "Make this page public?",
				description: `Anyone with the link can view it, including people outside ${ORGANIZATION} and people who aren't signed in.`,
				actionLabel: "Make public",
			}
		: null;

export const never = () => new Promise<void>(() => {});

/** The share popover's box: the width and surface the panel has in the apps. */
export const withSharePopover: Decorator = (Story) =>
	createElement(
		"div",
		{ className: "min-h-screen bg-background p-6" },
		createElement(
			"div",
			{
				className:
					"w-[32rem] max-w-full rounded-md border bg-popover text-popover-foreground shadow-md",
			},
			createElement(Story),
		),
	);
