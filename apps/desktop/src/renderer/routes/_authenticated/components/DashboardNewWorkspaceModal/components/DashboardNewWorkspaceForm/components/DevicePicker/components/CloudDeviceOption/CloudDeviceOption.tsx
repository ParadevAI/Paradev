import { Trans } from "@lingui/react/macro";
import { recordingUnmaskProps } from "@superset/shared/posthog-privacy";
import { DropdownMenuItem } from "@superset/ui/dropdown-menu";
import { HiCheck } from "react-icons/hi2";
import { CloudGlyph } from "renderer/routes/_authenticated/components/CloudGlyph";

interface CloudDeviceOptionProps {
	selected: boolean;
	/** The plan does not include cloud; choosing it offers an upgrade. */
	locked: boolean;
	onSelect: () => void;
}

export function CloudDeviceOption({
	selected,
	locked,
	onSelect,
}: CloudDeviceOptionProps) {
	return (
		<DropdownMenuItem {...recordingUnmaskProps} onSelect={onSelect}>
			<CloudGlyph className="size-4" />
			<span className="flex-1">
				<Trans>Cloud</Trans>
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
