import { Trans } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import {
	DropdownMenuCheckboxItem,
	DropdownMenuGroup,
} from "@superset/ui/dropdown-menu";
import { usePresetIcon } from "renderer/assets/app-icons/preset-icons";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { agentAccountName } from "renderer/routes/_authenticated/utils/agentAccounts";
import {
	MAX_SELECTED_ACCOUNTS,
	type railUsageAccounts,
} from "renderer/routes/_authenticated/utils/railUsageAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";

export function UsageAccountChoices({
	agent,
	choices,
	hideEmails,
	onSelect,
}: {
	agent: UsageAccount["agent"];
	choices: ReturnType<typeof railUsageAccounts>;
	hideEmails: boolean;
	onSelect: (ids: string[]) => void;
}) {
	const icon = usePresetIcon(agent);
	const selectedIds = choices
		.filter((choice) => choice.selected)
		.map((choice) => choice.id);
	return (
		<DropdownMenuGroup aria-label={QUOTA_AGENT_LABELS[agent]}>
			{choices.map(({ account, id, selected }, index) => {
				const name = agentAccountName(account) ?? account.sourceLabel;
				return (
					<DropdownMenuCheckboxItem
						key={id}
						indicator="end"
						checked={selected}
						disabled={!selected && selectedIds.length >= MAX_SELECTED_ACCOUNTS}
						onSelect={(event) => event.preventDefault()}
						onCheckedChange={(checked) => {
							const ids = checked
								? [...selectedIds, id]
								: selectedIds.filter((key) => key !== id);
							onSelect(ids);
						}}
					>
						<img
							src={icon}
							alt={QUOTA_AGENT_LABELS[agent]}
							className="size-4 shrink-0 object-contain"
						/>
						<span className="text-xs text-muted-foreground tabular-nums">
							{formatNumber(index + 1)}
						</span>
						<span className="min-w-0">
							<span className="block truncate text-xs">
								{hideEmails && name.includes("@") ? "••••••" : name}
							</span>
							<span className="block truncate text-[11px] text-muted-foreground">
								{account.plan}
							</span>
						</span>
						{account.isDefault && (
							<span className="ml-auto text-[11px] text-muted-foreground">
								<Trans>Default</Trans>
							</span>
						)}
					</DropdownMenuCheckboxItem>
				);
			})}
		</DropdownMenuGroup>
	);
}
