import type { ApiClient } from "../../context";
import { ToolError } from "../../errors";

export type Grantee =
	| { kind: "user"; userId: string }
	| { kind: "team"; teamId: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Users by id or email (an organization member), teams by id. */
export async function resolveGrantees(
	api: ApiClient,
	users: string[],
	teams: string[],
): Promise<Grantee[]> {
	if (users.length === 0 && teams.length === 0) {
		throw new ToolError(
			"Nobody to share with",
			"Pass users (emails or ids) or teams (ids); organization_members_list or `paradev organization members list` lists the members",
		);
	}
	const grantees: Grantee[] = [];
	for (const user of users) {
		if (UUID.test(user)) {
			grantees.push({ kind: "user", userId: user });
			continue;
		}
		const matches = await api.organization.members.list.query({
			search: user,
			limit: 100,
		});
		const member = matches.find(
			(candidate) => candidate.email.toLowerCase() === user.toLowerCase(),
		);
		if (!member) {
			throw new ToolError(
				`No member with email ${user} in this organization`,
				"organization_members_list or `paradev organization members list` lists the members",
			);
		}
		grantees.push({ kind: "user", userId: member.id });
	}
	for (const teamId of teams) grantees.push({ kind: "team", teamId });
	return grantees;
}
