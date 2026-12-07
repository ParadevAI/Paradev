import { z } from "zod";
import { cloudWorkspaceIdInput } from "./cloud-id-input";

export const shareInput = z.object({
	id: cloudWorkspaceIdInput,
	users: z
		.array(z.string().min(1))
		.optional()
		.describe(
			"Organization members by email or user id (see organization_members_list).",
		),
	teams: z.array(z.string().min(1)).optional().describe("Team ids."),
});
