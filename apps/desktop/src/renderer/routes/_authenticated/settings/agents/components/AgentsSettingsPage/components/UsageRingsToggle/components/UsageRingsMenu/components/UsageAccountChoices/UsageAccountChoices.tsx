import { Trans, useLingui } from "@lingui/react/macro";
import { Checkbox } from "@superset/ui/checkbox";
import { Label } from "@superset/ui/label";
import { useId, useState } from "react";
import { LuChevronDown, LuChevronRight } from "react-icons/lu";
import { usePresetIcon } from "renderer/assets/app-icons/preset-icons";
import {
	agentAccountName,
	routerAccountId,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import type { railUsageAccounts } from "renderer/routes/_authenticated/utils/railUsageAccounts";
import { QUOTA_AGENT_LABELS } from "renderer/utils/usage/quotaAgentLabels";

export function UsageAccountChoices({
	agent,
	choices,
	limit,
	hideEmails,
	hidden,
	onChange,
}: {
	agent: keyof typeof QUOTA_AGENT_LABELS;
	choices: ReturnType<typeof railUsageAccounts>;
	limit: number;
	hideEmails: boolean;
	hidden: boolean;
	onChange: (visible: boolean, ids?: string[]) => void;
}) {
	const { t } = useLingui();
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
	const names = choices.map(({ account }) => {
		const name = agentAccountName(account) ?? account.sourceLabel;
		return hideEmails && name.includes("@") ? "••••••" : name;
	});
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
					disabled={limit === 0}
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
				<fieldset id={id} aria-label={label} className="min-w-0 pl-6">
					{choices.map(({ account, id, selected }, index) => {
						const name = names[index];
						const duplicate = names.indexOf(name) !== names.lastIndexOf(name);
						const origin =
							routerAccountId(account) === null
								? account.sourceLabel
								: t({ message: "Managed" });
						const detail = [account.plan ?? account.label, origin]
							.filter((part) => part && part !== name)
							.join(" · ");
						return (
							<Label
								key={id}
								className="h-7 min-w-0 rounded-md px-2.5 text-xs font-normal hover:bg-accent"
							>
								<span className="min-w-0 flex-1 truncate">{name}</span>
								{duplicate &&
									detail &&
									!(hideEmails && detail.includes("@")) && (
										<span className="max-w-1/2 truncate text-[11px] text-muted-foreground">
											{detail}
										</span>
									)}
								{account.isDefault && (
									<span className="text-[11px] text-muted-foreground">
										<Trans>Default</Trans>
									</span>
								)}
								<Checkbox
									checked={visible && selected}
									disabled={
										limit === 0 ||
										(visible && !selected && selectedIds.length >= limit)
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
