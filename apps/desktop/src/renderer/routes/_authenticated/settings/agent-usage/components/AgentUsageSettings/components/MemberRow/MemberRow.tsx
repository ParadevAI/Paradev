import { Trans, useLingui } from "@lingui/react/macro";
import { formatCompactNumber } from "@superset/i18n/format";
import { Badge } from "@superset/ui/badge";
import { cn } from "@superset/ui/utils";
import { ChevronRight } from "lucide-react";
import type { RouterMember } from "renderer/hooks/host-service/useHostAgentRouter";
import { MEMBER_GRID } from "../../constants";
import { payerTotals } from "../../utils/payerTotals";
import { MemberAccount } from "./components/MemberAccount";

const AGENTS = [
	{ key: "claude", label: "Claude Code" },
	{ key: "codex", label: "Codex" },
	{ key: "pdev", label: "pdev" },
] as const;

export function MemberRow({
	member,
	open,
	onToggle,
}: {
	member: RouterMember;
	open: boolean;
	onToggle: () => void;
}) {
	const { t } = useLingui();
	const name = member.name ?? member.email ?? t({ message: "Unknown member" });
	const payers = payerTotals(member.usage.byPaidBy);
	const agents = AGENTS.filter(({ key }) => member.agents[key].length > 0);
	return (
		<li className="border-t first:border-t-0">
			<button
				type="button"
				onClick={onToggle}
				aria-expanded={open}
				className={cn(MEMBER_GRID, "py-3 text-left text-sm hover:bg-muted/40")}
			>
				<div className="min-w-0">
					<div className="truncate font-medium">{name}</div>
					{member.name && member.email && (
						<div className="truncate text-xs text-muted-foreground">
							{member.email}
						</div>
					)}
				</div>
				<div className="truncate text-muted-foreground">
					{agents.length === 0
						? t({ message: "No own accounts" })
						: agents.map(({ label }) => label).join(", ")}
				</div>
				<div className="flex flex-wrap gap-1.5">
					{member.attention.map((item) => (
						<Badge
							key={`${item.kind}-${item.agent}`}
							variant={item.kind === "signed_out" ? "destructive" : "warning"}
							title={item.message}
						>
							{item.kind === "signed_out" ? (
								<Trans>Signed out</Trans>
							) : (
								<Trans>At limit</Trans>
							)}
						</Badge>
					))}
				</div>
				<div
					className="text-right tabular-nums"
					title={t({
						message: `${formatCompactNumber(payers.own)} on own accounts, ${formatCompactNumber(payers.company)} on company keys, ${formatCompactNumber(payers.paradev)} paid by Paradev`,
					})}
				>
					<span className="sr-only">
						<Trans>Requests</Trans>{" "}
					</span>
					{formatCompactNumber(member.usage.requests)}
				</div>
				<ChevronRight
					className={cn("size-4 text-muted-foreground", open && "rotate-90")}
				/>
			</button>
			{open && (
				<div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-4 border-t bg-muted/20 px-4 py-4">
					{AGENTS.map(({ key, label }) => (
						<div key={key} className="space-y-2">
							<div className="flex items-baseline justify-between text-xs">
								<span className="font-medium">{label}</span>
								<span className="text-muted-foreground tabular-nums">
									{t({
										message: `${formatCompactNumber(member.usage.byAgent[key] ?? 0)} calls`,
									})}
								</span>
							</div>
							{member.agents[key].length === 0 ? (
								<p className="rounded-md border border-dashed p-3 text-xs text-muted-foreground">
									<Trans>
										No account. Calls go to company keys or Paradev.
									</Trans>
								</p>
							) : (
								member.agents[key].map((account) => (
									<MemberAccount key={account.id} account={account} />
								))
							)}
						</div>
					))}
				</div>
			)}
		</li>
	);
}
