import { db, dbWs } from "@superset/db/client";
import { organizations, v2Projects } from "@superset/db/schema";
import { parseGitHubRemote } from "@superset/shared/github-remote";
import type { TRPCRouterRecord } from "@trpc/server";
import { TRPCError } from "@trpc/server";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { assertCloudAccess, isMember } from "../../lib/cloud-guards";
import { personProcedure, userError } from "../../trpc";
import { mergeProjectReferences } from "./mergeProjectReferences";

export const projectRouter = {
	mergeReferences: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				sourceId: z.string().uuid(),
				targetId: z.string().uuid(),
				dryRun: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const organizationId = input.organizationId;
			if (!(await isMember(ctx, organizationId)))
				throw new TRPCError({
					code: "FORBIDDEN",
					message: "Not a member of this organization",
				});
			if (input.sourceId === input.targetId)
				throw new TRPCError({
					code: "BAD_REQUEST",
					message: "Projects must be different",
				});
			await dbWs.transaction((tx) =>
				mergeProjectReferences(tx, {
					...input,
					userId: ctx.session.user.id,
					checkEnvironmentAccess: () => assertCloudAccess(ctx, organizationId),
				}),
			);
			return { merged: true };
		}),
	findByGitHubRemote: personProcedure
		.input(
			z.object({
				organizationId: z.string().uuid(),
				repoCloneUrl: z.string().min(1),
			}),
		)
		.query(async ({ ctx, input }) => {
			if (!(await isMember(ctx, input.organizationId))) {
				throw userError({
					code: "FORBIDDEN",
					message: "Not a member of this organization",
					i18nKey: "serverError.v2Project.notAMemberOfThisOrganization",
				});
			}
			const parsed = parseGitHubRemote(input.repoCloneUrl);
			if (!parsed) return { candidates: [] };
			// GitHub slugs are case-insensitive; parseGitHubRemote returns a
			// canonical https URL. Compare lower-cased on both sides.
			const canonicalUrl = parsed.url.toLowerCase();

			const rows = await db
				.select({
					id: v2Projects.id,
					name: v2Projects.name,
					slug: v2Projects.slug,
					organizationId: v2Projects.organizationId,
					organizationName: organizations.name,
				})
				.from(v2Projects)
				.innerJoin(
					organizations,
					eq(v2Projects.organizationId, organizations.id),
				)
				.where(
					and(
						eq(sql`lower(${v2Projects.repoCloneUrl})`, canonicalUrl),
						eq(v2Projects.organizationId, input.organizationId),
					),
				);

			return { candidates: rows };
		}),
} satisfies TRPCRouterRecord;
