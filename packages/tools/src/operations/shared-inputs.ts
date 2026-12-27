import { z } from "zod";

export const hostIdInput = z
	.string()
	.min(1)
	.optional()
	.describe(
		"Host machineId the workspace lives on. Omit for a cloud workspace (accounts with cloud workspaces only).",
	);
