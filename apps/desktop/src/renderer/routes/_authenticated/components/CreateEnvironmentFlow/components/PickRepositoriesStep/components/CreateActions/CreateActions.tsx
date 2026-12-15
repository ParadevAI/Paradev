import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { ButtonGroup } from "@superset/ui/button-group";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { LuBot, LuChevronDown, LuSave } from "react-icons/lu";

interface CreateActionsProps {
	disabled: boolean;
	isStarting: boolean;
	onSetUp: () => void;
	onSave: () => void;
}

export function CreateActions({
	disabled,
	isStarting,
	onSetUp,
	onSave,
}: CreateActionsProps) {
	const { t } = useLingui();
	return (
		<ButtonGroup>
			<Button disabled={disabled || isStarting} onClick={onSetUp} size="sm">
				<LuBot className="size-3.5" />
				{isStarting ? (
					<Trans>Starting…</Trans>
				) : (
					<Trans>Set up with agent</Trans>
				)}
			</Button>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						aria-label={t({ message: "More ways to create" })}
						className="border-l border-primary-foreground/20 px-2"
						disabled={disabled || isStarting}
						size="sm"
					>
						<LuChevronDown className="size-3.5" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-64" sideOffset={6}>
					<DropdownMenuItem
						className="items-start gap-2.5 p-2.5"
						onSelect={onSave}
					>
						<LuSave className="mt-0.5 size-4" />
						<span className="flex min-w-0 flex-col gap-0.5">
							<Trans>Save without setup</Trans>
							<span className="text-xs text-muted-foreground">
								<Trans>
									Nothing installed yet. Start the agent later or write the
									install script.
								</Trans>
							</span>
						</span>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</ButtonGroup>
	);
}
