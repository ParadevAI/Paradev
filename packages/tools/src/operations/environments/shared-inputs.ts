import { z } from "zod";

export const environmentIdInput = z
	.string()
	.min(1)
	.describe("Environment ID, from environments_list.");

export const optionalEnvironmentIdInput = environmentIdInput
	.optional()
	.describe(
		"Environment ID, from environments_list. Required when the organization has several.",
	);

export const scopeInput = z.enum(["organization", "personal"]);
