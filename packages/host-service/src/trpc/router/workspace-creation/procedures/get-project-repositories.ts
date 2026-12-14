import { z } from "zod";
import { protectedProcedure } from "../../../index";
import { resolveGithubRepo } from "../shared/project-helpers";

export const getProjectRepositories = protectedProcedure
	.input(z.object({ projectIds: z.array(z.string()).min(1).max(50) }))
	.query(({ ctx, input }) =>
		Promise.all(
			input.projectIds.map(async (projectId) => {
				const repo = await resolveGithubRepo(ctx, projectId).catch(() => null);
				return {
					projectId,
					owner: repo?.owner ?? null,
					name: repo?.name ?? null,
				};
			}),
		),
	);
