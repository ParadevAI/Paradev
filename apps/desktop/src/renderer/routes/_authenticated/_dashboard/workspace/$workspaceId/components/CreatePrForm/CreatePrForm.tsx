import { Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Checkbox } from "@superset/ui/checkbox";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { Textarea } from "@superset/ui/textarea";
import { VscLoading } from "react-icons/vsc";
import { useChangesScope } from "../../hooks/useChangesScope";
import type { ShipActions } from "../../hooks/useShipActions";
import { BaseBranchSelector } from "../WorkspaceSidebar/hooks/useChangesTab/components/BaseBranchSelector";

interface CreatePrFormProps {
	actions: ShipActions;
}

export function CreatePrForm({ actions }: CreatePrFormProps) {
	const { t } = useLingui();
	const { status, baseBranch, setBaseBranch, isSettingBaseBranch, branches } =
		useChangesScope(actions.workspaceId);

	return (
		<div className="flex flex-col gap-2">
			<fieldset
				disabled={actions.isShipping}
				className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"
			>
				<span className="shrink-0">
					<Trans>Base branch</Trans>
				</span>
				<BaseBranchSelector
					branches={(branches.data?.branches ?? []).filter((b) => !b.isHead)}
					currentValue={baseBranch ?? status.data?.defaultBranch.name ?? "main"}
					onChange={setBaseBranch}
				/>
			</fieldset>
			<Input
				autoFocus
				value={actions.prTitle}
				onChange={(e) => actions.editPrTitle(e.target.value)}
				placeholder={t({
					message: "Pull request title",
				})}
				className="h-8 text-xs"
			/>
			<Textarea
				value={actions.prBody}
				onChange={(e) => actions.setPrBody(e.target.value)}
				placeholder={t({
					message: "Description (optional)",
				})}
				className="min-h-20 text-xs"
			/>
			<div className="flex items-center justify-between">
				<Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
					<Checkbox
						checked={actions.prDraft}
						onCheckedChange={(v) => actions.setPrDraft(v === true)}
					/>
					<Trans>Draft</Trans>
				</Label>
				<button
					type="button"
					onClick={() => void actions.createPr()}
					disabled={
						!actions.prTitle.trim() ||
						!actions.hasCommitsAhead ||
						actions.isShipping ||
						isSettingBaseBranch
					}
					className="flex h-7 items-center justify-center gap-1.5 rounded-md bg-primary px-2 text-xs font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
				>
					{actions.isShipping && (
						<SpinningIcon icon={VscLoading} className="size-3.5 animate-spin" />
					)}
					{actions.prDraft ? (
						<Trans>Create draft pull request</Trans>
					) : (
						<Trans>Create pull request</Trans>
					)}
				</button>
			</div>
		</div>
	);
}
