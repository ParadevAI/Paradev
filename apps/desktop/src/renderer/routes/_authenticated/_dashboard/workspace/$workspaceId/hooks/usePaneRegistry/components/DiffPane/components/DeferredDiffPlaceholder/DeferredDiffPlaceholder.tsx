import { Trans } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { LuFileCode, LuFileWarning, LuLoader } from "react-icons/lu";
import type { DeferredDiffReason } from "../../hooks/useDiffAnnotations";
import { DiffPlaceholder } from "../DiffPlaceholder";

interface DeferredDiffPlaceholderProps {
	reason: DeferredDiffReason;
	onRequest: () => void;
}

/** Stands in for a file whose diff isn't on screen: a generated artifact held
 * back on purpose, a patch still in flight, one that failed to load, or one
 * whose only change is whitespace while whitespace is ignored. */
export function DeferredDiffPlaceholder({
	reason,
	onRequest,
}: DeferredDiffPlaceholderProps) {
	if (reason === "loading") {
		return (
			<DiffPlaceholder
				icon={<SpinningIcon icon={LuLoader} className="size-4 animate-spin" />}
				message={<Trans>Loading diff…</Trans>}
			/>
		);
	}

	if (reason === "error") {
		return (
			<DiffPlaceholder
				icon={<LuFileWarning />}
				message={<Trans>Unable to load diff</Trans>}
			>
				<Button variant="outline" size="xs" onClick={onRequest}>
					<Trans>Retry</Trans>
				</Button>
			</DiffPlaceholder>
		);
	}

	if (reason === "whitespace-only") {
		return (
			<DiffPlaceholder
				icon={<LuFileCode />}
				message={<Trans>Only whitespace changed</Trans>}
			/>
		);
	}

	return (
		<DiffPlaceholder
			icon={<LuFileCode />}
			message={<Trans>Generated file hidden</Trans>}
		>
			<Button variant="outline" size="xs" onClick={onRequest}>
				<Trans>Load diff</Trans>
			</Button>
		</DiffPlaceholder>
	);
}
