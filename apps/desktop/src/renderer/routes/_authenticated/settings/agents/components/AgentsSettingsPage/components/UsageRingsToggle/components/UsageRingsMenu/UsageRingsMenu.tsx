import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { useId } from "react";
import { LuRotateCcw, LuSlidersHorizontal } from "react-icons/lu";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import {
	DEFAULT_PROVIDER_COUNT,
	hasCustomRailUsage,
	MAX_SELECTED_ACCOUNTS,
	railUsageAccounts,
} from "renderer/routes/_authenticated/utils/railUsageAccounts";
import {
	DEFAULT_RAIL_USAGE,
	type RailUsagePreferences,
} from "renderer/stores/settings";
import { QUOTA_AGENT_ORDER } from "renderer/utils/usage/quotaAgentLabels";
import { UsageAccountChoices } from "./components/UsageAccountChoices";

interface UsageRingsMenuProps {
	accounts: readonly UsageAccount[];
	showPdev: boolean;
	loading: boolean;
	hideEmails: boolean;
	disabled: boolean;
	preferences: RailUsagePreferences;
	onChange: (preferences: RailUsagePreferences) => void;
}

export function UsageRingsMenu({
	accounts,
	showPdev,
	loading,
	hideEmails,
	disabled,
	preferences,
	onChange,
}: UsageRingsMenuProps) {
	const titleId = useId();
	const { selectedAccounts } = preferences;
	const groups = QUOTA_AGENT_ORDER.flatMap((agent) => {
		const choices = railUsageAccounts(accounts, agent, selectedAccounts[agent]);
		if (!choices.length) return [];
		const unavailable =
			selectedAccounts[agent]?.filter(
				(id) => !choices.some((choice) => choice.ids.includes(id)),
			) ?? [];
		return [{ agent, choices, unavailable }];
	});
	const canReset = hasCustomRailUsage(preferences);
	const providers = showPdev
		? [...groups, { agent: "pdev" as const, choices: [], unavailable: [] }]
		: groups;
	const defaults = providers.slice(0, DEFAULT_PROVIDER_COUNT);
	const hiddenProviders = canReset
		? preferences.hiddenProviders
		: [...QUOTA_AGENT_ORDER, "pdev" as const].filter(
				(agent) => !defaults.some((provider) => provider.agent === agent),
			);

	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					variant="ghost"
					size="xs"
					className="text-muted-foreground"
					disabled={disabled}
					aria-describedby="usage-rail-rings-label"
				>
					<LuSlidersHorizontal className="size-3.5" />
					<Trans>Customize</Trans>
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="end"
				aria-labelledby={titleId}
				className="w-80 max-w-[calc(100vw-1rem)] max-h-(--radix-popover-content-available-height) overflow-y-auto rounded-lg p-1"
			>
				<h3
					id={titleId}
					className="px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground"
				>
					<Trans>Providers</Trans>
				</h3>
				{providers.length === 0 && (
					<p className="px-2.5 py-3 text-sm text-muted-foreground">
						{loading ? (
							<Trans>Loading…</Trans>
						) : (
							<Trans>Usage unavailable</Trans>
						)}
					</p>
				)}
				{providers.map(({ agent, choices, unavailable }) => (
					<UsageAccountChoices
						key={agent}
						agent={agent}
						choices={choices}
						limit={MAX_SELECTED_ACCOUNTS - unavailable.length}
						hideEmails={hideEmails}
						hidden={hiddenProviders.includes(agent)}
						onChange={(visible, ids) => {
							const next = { ...selectedAccounts };
							if (agent !== "pdev" && ids) {
								if (ids.length + unavailable.length > MAX_SELECTED_ACCOUNTS)
									return;
								next[agent] = [...ids, ...unavailable];
							}
							onChange({
								customized: true,
								selectedAccounts: next,
								hiddenProviders: visible
									? hiddenProviders.filter((id) => id !== agent)
									: [...hiddenProviders, agent],
							});
						}}
					/>
				))}
				<div className="mt-1 border-t pt-1">
					<Button
						variant="ghost"
						size="sm"
						className="w-full justify-start gap-2 text-xs text-muted-foreground"
						onClick={() => onChange(DEFAULT_RAIL_USAGE)}
						disabled={!canReset}
					>
						<LuRotateCcw className="size-3.5" />
						<Trans>Reset to defaults</Trans>
					</Button>
				</div>
			</PopoverContent>
		</Popover>
	);
}
