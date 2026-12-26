import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { ToggleGroup, ToggleGroupItem } from "@superset/ui/toggle-group";
import { cn } from "@superset/ui/utils";
import { useState } from "react";
import { useHostRouterOrganizationMembers } from "renderer/hooks/host-service/useHostAgentRouter";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { MemberRow } from "./components/MemberRow";
import { UsageInsights } from "./components/UsageInsights";
import { MEMBER_GRID } from "./constants";

const PERIODS = [7, 30, 90] as const;

export function AgentUsageSettings() {
	const { t } = useLingui();
	const { activeHostUrl } = useLocalHostService();
	const [days, setDays] = useState<number>(30);
	const [openId, setOpenId] = useState<string | null>(null);
	const query = useHostRouterOrganizationMembers(activeHostUrl, days);
	const members = query.data?.members ?? [];

	return (
		<div className="@container/usage space-y-6 p-6">
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<h2 className="text-xl font-semibold">
						<Trans>Agent usage</Trans>
					</h2>
					<p className="text-sm text-muted-foreground">
						<Trans>
							Who uses Claude Code, Codex and pdev, on whose account, and who is
							blocked.
						</Trans>
					</p>
				</div>
				<ToggleGroup
					type="single"
					size="sm"
					variant="outline"
					value={String(days)}
					onValueChange={(value) => value && setDays(Number(value))}
				>
					{PERIODS.map((period) => (
						<ToggleGroupItem
							key={period}
							value={String(period)}
							className="px-3 text-xs"
						>
							{t({ message: `${period} days` })}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			</div>

			{query.isPending ? (
				<p className="text-sm text-muted-foreground">
					<Trans>Loading…</Trans>
				</p>
			) : query.isError ? (
				<p className="text-sm text-destructive">{errorMessage(query.error)}</p>
			) : (
				<>
					<UsageInsights members={members} />
					{members.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							<Trans>
								No one has added an agent account or made an agent call yet.
							</Trans>
						</p>
					) : (
						<div className="overflow-x-auto rounded-lg border">
							<div className="min-w-[34rem]">
								<div
									className={cn(
										MEMBER_GRID,
										"border-b py-2 text-xs font-medium text-muted-foreground",
									)}
								>
									<span>
										<Trans>Member</Trans>
									</span>
									<span>
										<Trans>Agent</Trans>
									</span>
									<span>
										<Trans>Attention</Trans>
									</span>
									<span className="text-right">
										<Trans>Requests</Trans>
									</span>
								</div>
								<ul>
									{members.map((member) => (
										<MemberRow
											key={member.userId}
											member={member}
											open={openId === member.userId}
											onToggle={() =>
												setOpenId((current) =>
													current === member.userId ? null : member.userId,
												)
											}
										/>
									))}
								</ul>
							</div>
						</div>
					)}
				</>
			)}
		</div>
	);
}
