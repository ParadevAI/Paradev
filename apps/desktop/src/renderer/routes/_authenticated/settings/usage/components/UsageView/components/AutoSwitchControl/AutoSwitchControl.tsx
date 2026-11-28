import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { Switch } from "@superset/ui/switch";
import { useId } from "react";
import type { useAccountAutoSwitch } from "../../../../hooks/useAccountAutoSwitch";
import type { ManagedAgent } from "../../utils/visibleQuotaAgents";

/**
 * "Switch accounts when out of quota" for one provider, with the shared
 * used-percent threshold. Shown only when the provider has another account
 * to switch to.
 */
export function AutoSwitchControl({
	agent,
	autoSwitch,
}: {
	agent: ManagedAgent;
	autoSwitch: ReturnType<typeof useAccountAutoSwitch>;
}) {
	const { t } = useLingui();
	const id = useId();
	const state = autoSwitch.query.data;
	if (!state) return null;
	const { settings, thresholds } = state;
	const enabled = settings[agent];

	const save = (next: typeof settings) => {
		autoSwitch.mutation.mutate(next, {
			onError: (error) => toast.error(errorMessage(error)),
		});
	};

	return (
		<div className="flex items-center gap-2 text-[10px] text-muted-foreground">
			<Switch
				id={id}
				className="scale-75"
				checked={enabled}
				onCheckedChange={(checked) => save({ ...settings, [agent]: checked })}
			/>
			<label htmlFor={id} className="cursor-pointer">
				<Trans>Switch accounts when out of quota</Trans>
			</label>
			{enabled && (
				<Select
					value={String(settings.thresholdPercent)}
					onValueChange={(value) =>
						save({ ...settings, thresholdPercent: Number(value) })
					}
				>
					<SelectTrigger
						size="sm"
						className="gap-1 px-1.5 text-[10px] data-[size=sm]:h-5"
						aria-label={t({ message: "Quota threshold" })}
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{thresholds.map((threshold) => (
							<SelectItem
								key={threshold}
								value={String(threshold)}
								className="text-xs"
							>
								{t({ message: `at ${threshold}% used` })}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			)}
		</div>
	);
}
