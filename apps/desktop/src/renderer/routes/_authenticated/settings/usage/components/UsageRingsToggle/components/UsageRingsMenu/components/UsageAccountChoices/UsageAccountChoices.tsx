import { Trans } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import { Checkbox } from "@superset/ui/checkbox";
import { Label } from "@superset/ui/label";
import { useId, useState } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import { usePresetIcon } from "renderer/assets/app-icons/preset-icons";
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
	hidden,
	onChange,
}: {
	agent: keyof typeof QUOTA_AGENT_LABELS;
	choices: ReturnType<typeof railUsageAccounts>;
	hideEmails: boolean;
	hidden: boolean;
	onChange: (visible: boolean, ids?: string[]) => void;
}) {
	const icon = usePresetIcon(agent);
	const label = QUOTA_AGENT_LABELS[agent];
	const id = useId();
	const [expanded, setExpanded] = useState(!hidden);
	const multiple = choices.length > 1;
	const selectedIds = choices
		.filter((choice) => choice.selected)
		.map((choice) => choice.id);
	const visible = !hidden && (agent === "pdev" || selectedIds.length > 0);
	const partial = visible && selectedIds.length < choices.length;
	const heading = (
		<>
			<img src={icon} alt="" className="size-4 object-contain" />
			{label}
		</>
	);
	return (
		<div>
			<div className="flex items-center gap-2 rounded-md px-2.5 hover:bg-accent">
				{multiple ? (
					<button
						type="button"
						className="flex h-9 flex-1 items-center gap-2 rounded-sm text-sm focus-visible:ring-1 focus-visible:ring-ring outline-none"
						aria-expanded={expanded}
						aria-controls={expanded ? id : undefined}
						onClick={() => setExpanded(!expanded)}
					>
						{heading}
						{expanded ? (
							<LuChevronDown className="size-3.5 text-muted-foreground" />
						) : (
							<LuChevronRight className="size-3.5 text-muted-foreground" />
						)}
					</button>
				) : (
					<Label htmlFor={id} className="h-9 flex-1 font-normal">
						{heading}
					</Label>
				)}
				<Checkbox
					id={multiple ? undefined : id}
					aria-label={label}
					checked={partial ? "indeterminate" : visible}
					onCheckedChange={() => {
						setExpanded(!visible);
						const fallback =
							choices.find((choice) => choice.account.isDefault) ?? choices[0];
						onChange(
							!visible,
							!selectedIds.length && fallback ? [fallback.id] : undefined,
						);
					}}
				/>
			</div>
			{multiple && expanded && (
				<fieldset
					id={id}
					aria-label={label}
					className="relative mb-1 ml-4 min-w-0 border-l pl-2"
				>
					{choices.map(({ account, id, selected }, index) => {
						const name = agentAccountName(account) ?? account.sourceLabel;
						return (
							<Label
								key={id}
								className="flex min-w-0 gap-2 rounded-md px-2.5 py-1.5 font-normal hover:bg-accent"
							>
								<span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[10px] text-muted-foreground tabular-nums">
									{formatNumber(index + 1)}
								</span>
								<span className="min-w-0 flex-1">
									<span className="block truncate text-xs">
										{hideEmails && name.includes("@") ? "••••••" : name}
									</span>
									{account.plan && (
										<span className="block truncate text-[11px] text-muted-foreground">
											{account.plan}
										</span>
									)}
								</span>
								{account.isDefault && (
									<span className="rounded bg-muted px-1.5 py-1 text-[10px] text-muted-foreground">
										<Trans>Default</Trans>
									</span>
								)}
								<Checkbox
									checked={visible && selected}
									disabled={
										visible &&
										!selected &&
										selectedIds.length >= MAX_SELECTED_ACCOUNTS
									}
									onCheckedChange={(checked) => {
										const ids = checked
											? [...(visible ? selectedIds : []), id]
											: selectedIds.filter((key) => key !== id);
										onChange(ids.length > 0, ids.length ? ids : undefined);
									}}
								/>
							</Label>
						);
					})}
				</fieldset>
			)}
		</div>
	);
}
