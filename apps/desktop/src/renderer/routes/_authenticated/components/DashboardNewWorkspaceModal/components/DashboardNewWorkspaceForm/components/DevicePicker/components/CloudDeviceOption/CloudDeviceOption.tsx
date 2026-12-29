import { Trans, useLingui } from "@lingui/react/macro";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { HiCheck } from "react-icons/hi2";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";

interface CloudDeviceOptionProps {
	selected: boolean;
	workspace?: boolean;
	disabled?: boolean;
	/** The plan does not include cloud; choosing it offers an upgrade. */
	locked: boolean;
	onSelect: () => void;
}

export function CloudDeviceOption({
	selected,
	workspace = false,
	disabled,
	locked,
	onSelect,
}: CloudDeviceOptionProps) {
	const { t } = useLingui();
	const showAction = workspace && !selected;
	return (
		<DropdownMenuItem
			disabled={disabled}
			onSelect={onSelect}
			title={
				showAction
					? t({
							message:
								"Paradev Cloud keeps your coding agents working after you close your laptop.",
						})
					: undefined
			}
		>
			<CloudGlyph className="size-4" />
			<span className="flex-1">
				{showAction ? <Trans>Run in Cloud</Trans> : <Trans>Cloud</Trans>}
			</span>
			{locked && (
				<span className="rounded-sm border border-border px-1.5 py-px text-[10px] font-medium text-muted-foreground">
					<Trans>Pro</Trans>
				</span>
			)}
			{selected && <HiCheck className="size-4" />}
		</DropdownMenuItem>
	);
}
