import type {
	ShareGrantee,
	SharePerson,
	ShareRoleOption,
} from "@superset/shared/sharing";
import { Building2, Globe, Lock } from "lucide-react-native";
import type { GeneralAccess, GeneralAccessOption } from "./types";

export const PAGE_ROLES: ShareRoleOption[] = [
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

export const WORKSPACE_ROLES: ShareRoleOption[] = [
	{
		id: "full",
		label: "Full access",
		description: "Open terminals and prompt agents",
	},
];

export const MAYA: SharePerson = {
	userId: "user_maya",
	name: "Maya Chen",
	email: "maya@northwind.dev",
	image: null,
};

export const DIEGO: SharePerson = {
	userId: "user_diego",
	name: "Diego Alvarez",
	email: "diego@northwind.dev",
	image: null,
};

export const MEMBER: ShareGrantee = { kind: "user", role: "comment", ...DIEGO };

export const TEAM: ShareGrantee = {
	kind: "team",
	teamId: "team_platform",
	name: "Platform",
	memberCount: 6,
	role: "view",
};

export const INVITATION: ShareGrantee = {
	kind: "invitation",
	invitationId: "inv_priya",
	email: "priya.raman@contractor.io",
	role: "edit",
};

const OPTIONS: GeneralAccessOption[] = [
	{
		value: "just_me",
		label: "Only people invited",
		description: "Only the people listed above can open it",
		icon: Lock,
	},
	{
		value: "org",
		label: "Anyone in Northwind",
		description: "Anyone in Northwind with the link can open it",
		icon: Building2,
		organization: { name: "Northwind", logo: null },
	},
	{
		value: "everyone",
		label: "Anyone with the link",
		description: "Anyone with the link can view it, signed in or not",
		icon: Globe,
	},
];

export function generalAccess(value: string, role?: string): GeneralAccess {
	return {
		value,
		options: OPTIONS,
		onChange: async () => {},
		role: role ? { value: role, onChange: async () => {} } : undefined,
	};
}
