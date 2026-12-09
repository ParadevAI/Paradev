import { z } from "zod";

export const cloudWorkspaceIdInput = z
	.string()
	.min(1)
	.describe("Cloud workspace UUID (see workspaces_list without hostId).");
