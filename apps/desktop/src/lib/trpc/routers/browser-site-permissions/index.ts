import { SITE_PERMISSIONS } from "main/lib/browser/site-permissions/decide-site-permission";
import { sitePermissionStore } from "main/lib/browser/site-permissions/site-permission-store";
import { z } from "zod";
import { publicProcedure, router } from "../..";

export const createBrowserSitePermissionsRouter = () => {
	return router({
		list: publicProcedure.query(async () => {
			await sitePermissionStore.init();
			return sitePermissionStore.list();
		}),
		remove: publicProcedure
			.input(
				z.object({
					origin: z.string(),
					permission: z.enum(SITE_PERMISSIONS),
				}),
			)
			.mutation(({ input }) =>
				sitePermissionStore.remove(input.origin, input.permission),
			),
	});
};
