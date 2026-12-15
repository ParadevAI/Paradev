import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { LuRotateCcw, LuSlidersHorizontal } from "react-icons/lu";
import {
	getPresetIcon,
	useIsDarkTheme,
} from "renderer/assets/app-icons/preset-icons";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import { railUsageAccounts } from "renderer/routes/_authenticated/utils/railUsageAccounts";
import {
	DEFAULT_RAIL_USAGE,
	type RailUsagePreferences,
} from "renderer/stores/settings";
import {
	QUOTA_AGENT_LABELS,
	QUOTA_AGENT_ORDER,
} from "renderer/utils/usage/quotaAgentLabels";
import { UsageAccountChoices } from "./components/UsageAccountChoices";

interface UsageRingsMenuProps {
	accounts: readonly UsageAccount[];
	showPdev: boolean;
	hideEmails: boolean;
	disabled: boolean;
	preferences: RailUsagePreferences;
	onChange: (preferences: RailUsagePreferences) => void;
}

export function UsageRingsMenu({
	accounts,
	showPdev,
	hideEmails,
	disabled,
	preferences,
	onChange,
}: UsageRingsMenuProps) {
	const isDark = useIsDarkTheme();
	const { hiddenProviders, selectedAccounts } = preferences;
	const providers = showPdev
		? [...QUOTA_AGENT_ORDER, "pdev" as const]
		: QUOTA_AGENT_ORDER;
	const groups = QUOTA_AGENT_ORDER.flatMap((agent) => {
		if (hiddenProviders.includes(agent)) return [];
		const choices = railUsageAccounts(accounts, agent, selectedAccounts[agent]);
		return choices.length > 1 ||
			(choices.length === 1 && selectedAccounts[agent])
			? [{ agent, choices }]
			: [];
	});

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<Button
					variant="outline"
					size="sm"
					disabled={disabled}
					aria-describedby="usage-rail-rings-label"
				>
					<LuSlidersHorizontal className="size-3.5" />
					<Trans>Customize</Trans>
				</Button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="end"
				className="w-72 max-w-[calc(100vw-1rem)]"
			>
				<DropdownMenuLabel className="text-xs text-muted-foreground">
					<Trans>Providers</Trans>
				</DropdownMenuLabel>
				{providers.map((agent) => (
					<DropdownMenuCheckboxItem
						key={agent}
						indicator="end"
						checked={!hiddenProviders.includes(agent)}
						onCheckedChange={(checked) =>
							onChange({
								...preferences,
								hiddenProviders: checked
									? hiddenProviders.filter((id) => id !== agent)
									: [...hiddenProviders, agent],
							})
						}
						onSelect={(event) => event.preventDefault()}
					>
						<img
							src={getPresetIcon(agent, isDark)}
							alt=""
							className="size-4 object-contain"
						/>
						{QUOTA_AGENT_LABELS[agent]}
					</DropdownMenuCheckboxItem>
				))}
				{groups.length > 0 && (
					<>
						<DropdownMenuSeparator />
						<DropdownMenuLabel className="text-xs text-muted-foreground">
							<Trans>Accounts</Trans>
						</DropdownMenuLabel>
						{groups.map(({ agent, choices }) => (
							<UsageAccountChoices
								key={agent}
								agent={agent}
								choices={choices}
								hideEmails={hideEmails}
								onSelect={(ids) => {
									const next = { ...selectedAccounts };
									if (ids.length) next[agent] = ids;
									else delete next[agent];
									onChange({
										selectedAccounts: next,
										hiddenProviders: ids.length
											? hiddenProviders
											: [...hiddenProviders, agent],
									});
								}}
							/>
						))}
					</>
				)}
				<DropdownMenuSeparator />
				<DropdownMenuItem
					onSelect={() => onChange(DEFAULT_RAIL_USAGE)}
					disabled={
						!hiddenProviders.length && !Object.keys(selectedAccounts).length
					}
				>
					<LuRotateCcw />
					<Trans>Reset to defaults</Trans>
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
