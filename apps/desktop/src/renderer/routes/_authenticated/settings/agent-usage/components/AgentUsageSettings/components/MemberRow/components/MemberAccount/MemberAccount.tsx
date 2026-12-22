import { Trans, useLingui } from "@lingui/react/macro";
import { formatCompactNumber, formatPercent } from "@superset/i18n/format";
import { Badge } from "@superset/ui/badge";
import { cn } from "@superset/ui/utils";
import type { RouterMember } from "renderer/hooks/host-service/useHostAgentRouter";

type Account = RouterMember["agents"]["claude"][number];

export function MemberAccount({ account }: { account: Account }) {
	const { t } = useLingui();
	const status = {
		ok: { label: t({ message: "Working" }), variant: "success" },
		limit_reached: { label: t({ message: "At limit" }), variant: "warning" },
		expired: { label: t({ message: "Signed out" }), variant: "destructive" },
		revoked: { label: t({ message: "Revoked" }), variant: "destructive" },
	}[account.status] as {
		label: string;
		variant: "success" | "warning" | "destructive";
	};
	const name = account.label ?? account.email ?? account.hint;
	const calls = formatCompactNumber(account.requests30d);
	return (
		<div
			className={cn(
				"rounded-md border bg-background/40 p-3",
				account.order === null && "opacity-70",
			)}
		>
			<div className="flex items-start gap-2">
				<span className="mt-px w-4 shrink-0 text-xs tabular-nums text-muted-foreground">
					{account.order ?? "×"}
				</span>
				<div className="min-w-0 flex-1">
					<div className="truncate text-sm font-medium">{name}</div>
					<div className="truncate text-xs text-muted-foreground">
						{account.kind === "api_key"
							? t({ message: `${account.provider} API key` })
							: (account.plan ?? t({ message: "Subscription" }))}{" "}
						· {account.hint}
					</div>
				</div>
				<Badge
					variant={status.variant}
					title={account.statusDetail ?? undefined}
				>
					{status.label}
				</Badge>
			</div>
			{account.quota.length > 0 && (
				<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 pl-6 text-xs text-muted-foreground tabular-nums">
					{account.quota.map((window) => (
						<span key={window.id}>
							{window.label}{" "}
							{formatPercent(window.usedPercent / 100, {
								maximumFractionDigits: 0,
							})}
						</span>
					))}
				</div>
			)}
			<div className="mt-2 pl-6 text-xs text-muted-foreground">
				<Trans>{calls} calls in 30 days</Trans>
			</div>
		</div>
	);
}
