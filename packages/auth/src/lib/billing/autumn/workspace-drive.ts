import {
	WORKSPACE_DRIVE_GB_FEATURE_ID,
	workspaceDriveGb,
} from "@superset/shared/billing";
import type { getAutumnCustomer } from "./customer";

type Balances = Awaited<ReturnType<typeof getAutumnCustomer>>["balances"];

/** The drive size the plan grants in GiB; null with no such feature or an amount Vercel refuses. */
export function workspaceDriveGbFromBalances(
	balances: Balances,
): number | null {
	const balance = balances[WORKSPACE_DRIVE_GB_FEATURE_ID];
	return balance?.unlimited ? null : workspaceDriveGb(balance?.granted);
}
