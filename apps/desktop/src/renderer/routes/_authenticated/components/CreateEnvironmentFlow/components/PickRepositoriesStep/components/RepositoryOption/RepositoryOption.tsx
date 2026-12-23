import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";
import { CommandItem } from "@superset/ui/command";
import { cn } from "@superset/ui/utils";
import { HiCheck } from "react-icons/hi2";
import { LuStar } from "react-icons/lu";

interface RepositoryOptionProps {
	fullName: string;
	checked: boolean;
	mark: "primary" | "makePrimary" | null;
	onToggle: () => void;
	onMakePrimary: () => void;
}

export function RepositoryOption({
	fullName,
	checked,
	mark,
	onToggle,
	onMakePrimary,
}: RepositoryOptionProps) {
	return (
		<CommandItem
			aria-checked={checked}
			className="rounded-md"
			onSelect={onToggle}
			value={fullName}
		>
			<span
				aria-hidden
				className={cn(
					"flex size-4 shrink-0 items-center justify-center rounded border",
					checked
						? "border-primary bg-primary text-primary-foreground"
						: "border-muted-foreground/40",
				)}
			>
				{checked && <HiCheck className="size-3" />}
			</span>
			<span className="min-w-0 flex-1 truncate">{fullName}</span>
			{mark === "primary" && (
				<Badge className="gap-1 text-[10px]" variant="secondary">
					<LuStar className="size-3" />
					<Trans>Primary</Trans>
				</Badge>
			)}
			{mark === "makePrimary" && (
				<button
					className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
					onClick={(event) => {
						event.stopPropagation();
						onMakePrimary();
					}}
					type="button"
				>
					<Trans>Make primary</Trans>
				</button>
			)}
		</CommandItem>
	);
}
