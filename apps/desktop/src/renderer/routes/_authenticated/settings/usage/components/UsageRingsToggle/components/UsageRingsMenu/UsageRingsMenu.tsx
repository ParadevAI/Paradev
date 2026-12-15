import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { useId } from "react";
import { LuRotateCcw, LuSlidersHorizontal } from "react-icons/lu";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import {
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
	const { hiddenProviders, selectedAccounts } = preferences;
	const groups = QUOTA_AGENT_ORDER.flatMap((agent) => {
		const choices = railUsageAccounts(accounts, agent, selectedAccounts[agent]);
		return choices.length ? [{ agent, choices }] : [];
	});
	const canReset =
		hiddenProviders.length > 0 || Object.keys(selectedAccounts).length > 0;
	const providers = showPdev
		? [...groups, { agent: "pdev" as const, choices: [] }]
		: groups;

	return (
		<Popover>
			<PopoverTrigger asChild>
				<Button
					variant="outline"
					size="sm"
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
				{providers.map(({ agent, choices }) => (
					<UsageAccountChoices
						key={agent}
						agent={agent}
						choices={choices}
						hideEmails={hideEmails}
						hidden={hiddenProviders.includes(agent)}
						onChange={(visible, ids) => {
							const next = { ...selectedAccounts };
							if (agent !== "pdev" && ids) {
								const unavailable =
									selectedAccounts[agent]?.filter(
										(id) => !choices.some((choice) => choice.id === id),
									) ?? [];
								next[agent] = [...ids, ...unavailable].slice(
									0,
									MAX_SELECTED_ACCOUNTS,
								);
							}
							onChange({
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
