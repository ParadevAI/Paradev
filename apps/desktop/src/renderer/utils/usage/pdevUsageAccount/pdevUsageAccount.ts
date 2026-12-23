import type { RouterPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";

export type PdevUsageAccount = Pick<
	UsageAccount,
	"accountKey" | "email" | "label" | "plan"
> & {
	agent: "pdev";
	windows: (UsageAccount["windows"][number] & {
		spentUsd: number;
		limitUsd: number;
	})[];
};

/** pdev's limits in the shape the Claude and Codex usage views read. */
export function pdevUsageAccount(usage: RouterPdevUsage): PdevUsageAccount {
	return {
		agent: "pdev",
		accountKey: "pdev",
		email: null,
		label: null,
		plan: null,
		windows: usage.windows.map((window) => ({
			...window,
			resetsAt: window.resetsAt ? new Date(window.resetsAt) : null,
		})),
	};
}
