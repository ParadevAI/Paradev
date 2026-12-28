import {
	environmentScopeValues,
	environmentSourceKindEnum,
} from "@superset/db/enums";
import { z } from "zod";

export const environmentOutputSchema = z.object({
	id: z.string(),
	organizationId: z.string(),
	name: z.string(),
	provider: z.string(),
	sourceKind: environmentSourceKindEnum,
	sourceRef: z.string(),
	region: z.string(),
	bundleSha: z.string(),
	version: z.number(),
	primaryRepositoryId: z.string().nullable(),
	scope: z.enum(environmentScopeValues),
	machineSize: z.string().nullable(),
	config: z.string().nullable(),
	createdByUserId: z.string().nullable(),
	archivedAt: z.date().nullable(),
	createdAt: z.date(),
	updatedAt: z.date(),
});

export const environmentDetailOutputSchema = environmentOutputSchema.extend({
	repositories: z.array(
		z.object({
			id: z.string(),
			fullName: z.string(),
			owner: z.string(),
			name: z.string(),
			defaultBranch: z.string(),
		}),
	),
	projectIds: z.array(z.string()),
});

export const createEnvironmentOutputSchema = environmentOutputSchema.extend({
	primaryRepositoryId: z.string(),
});
