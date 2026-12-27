import type { CloudUsageTarget } from "@superset/ui/cloud-usage-page";
import { linkOptions } from "@tanstack/react-router";

export function cloudUsageRoute(to: CloudUsageTarget) {
	switch (to.view) {
		case "overview":
			return linkOptions({
				to: "/settings/cloud-usage",
				search: { period: to.period },
			});
		case "workspaces": {
			const { view: _, ...search } = to;
			return linkOptions({ to: "/settings/cloud-usage/workspaces", search });
		}
		case "workspace":
			return linkOptions({
				to: "/settings/cloud-usage/workspaces/$workspaceId",
				params: { workspaceId: to.workspaceId },
				search: { period: to.period, rows: to.rows, page: to.page },
			});
		case "billing":
			return linkOptions({ to: "/settings/billing" });
	}
}
