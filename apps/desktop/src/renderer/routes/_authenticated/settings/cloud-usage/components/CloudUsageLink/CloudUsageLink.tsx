import type { CloudUsageLink as LinkType } from "@superset/ui/cloud-usage-page";
import { Link } from "@tanstack/react-router";
import { cloudUsageRoute } from "../../utils/cloudUsageRoute";

export const CloudUsageLink: LinkType = ({ to, ...props }) => (
	<Link {...cloudUsageRoute(to)} {...props} />
);
