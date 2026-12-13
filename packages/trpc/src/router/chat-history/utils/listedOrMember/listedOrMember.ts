import { tokenOrganizationIds } from "../../../../lib/token-organizations";
import { requireActiveOrgMembership } from "../../../utils/active-org";

type MemberCtx = Parameters<typeof requireActiveOrgMembership>[0];

export async function listedOrMember(
	ctx: MemberCtx,
	verify: (ctx: MemberCtx) => Promise<string> = requireActiveOrgMembership,
): Promise<string> {
	const organizationId = ctx.activeOrganizationId;
	if (
		organizationId &&
		tokenOrganizationIds(ctx.session)?.includes(organizationId)
	) {
		return organizationId;
	}
	return verify(ctx);
}
