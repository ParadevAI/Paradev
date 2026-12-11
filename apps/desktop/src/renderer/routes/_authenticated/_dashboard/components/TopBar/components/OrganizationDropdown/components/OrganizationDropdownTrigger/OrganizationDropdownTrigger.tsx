import { useLingui } from "@lingui/react/macro";
import { Avatar } from "@superset/ui/atoms/Avatar";
import { Badge } from "@superset/ui/badge";
import type { ComponentProps } from "react";
import { HiChevronUpDown } from "react-icons/hi2";

export type OrganizationDropdownVariant =
	| "topbar"
	| "expanded"
	| "collapsed"
	| "rail";

interface OrganizationDropdownTriggerProps extends ComponentProps<"button"> {
	variant: OrganizationDropdownVariant;
	displayName: string;
	organizationName?: string;
	organizationLogo?: string | null;
	userName?: string | null;
	userImage?: string | null;
	planLabel?: string | null;
}

export function OrganizationDropdownTrigger({
	variant,
	displayName,
	organizationName,
	organizationLogo,
	userName,
	userImage,
	planLabel,
	...props
}: OrganizationDropdownTriggerProps) {
	const { t } = useLingui();
	const menuLabel = (
		<span className="sr-only">{t({ message: "Organization menu" })} </span>
	);
	const planBadge = planLabel ? (
		<Badge
			variant="default"
			className="px-1 py-0 text-[9px] leading-none uppercase tracking-wide h-3.5 bg-muted-foreground text-background transition-colors group-hover:bg-highlight group-hover:text-highlight-foreground"
		>
			{planLabel}
		</Badge>
	) : null;

	if (variant === "rail") {
		return (
			<button
				type="button"
				className="flex size-[30px] items-center justify-center rounded-full transition-colors hover:bg-fill-hover"
				{...props}
			>
				{menuLabel}
				<span className="sr-only">{userName ?? displayName}</span>
				<Avatar
					size="sm"
					fullName={userName ?? organizationName}
					image={userImage ?? undefined}
					className="size-[22px] rounded-full"
				/>
			</button>
		);
	}
	if (variant === "collapsed") {
		return (
			<button
				type="button"
				className="flex size-8 items-center justify-center rounded-md transition-colors text-muted-foreground hover:bg-fill-hover"
				{...props}
			>
				{menuLabel}
				<span className="sr-only">{displayName}</span>
				<Avatar
					size="xs"
					fullName={organizationName}
					image={organizationLogo}
					className="rounded size-4"
				/>
			</button>
		);
	}
	if (variant === "expanded") {
		return (
			<button
				type="button"
				className="group flex w-full items-center gap-2 rounded-md px-2 py-1 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-fill-hover hover:text-foreground min-w-0"
				{...props}
			>
				{menuLabel}
				<Avatar
					size="xs"
					fullName={organizationName}
					image={organizationLogo}
					className="rounded size-4 shrink-0"
				/>
				<span className="truncate">{displayName}</span>
				{planBadge}
			</button>
		);
	}
	return (
		<button
			type="button"
			className="group no-drag flex items-center gap-1.5 h-6 px-1.5 rounded border border-border/60 bg-secondary/50 hover:bg-secondary hover:border-border transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
			{...props}
		>
			{menuLabel}
			<Avatar
				size="xs"
				fullName={organizationName}
				image={organizationLogo}
				className="rounded size-4"
			/>
			<span className="text-xs font-medium truncate max-w-32">
				{displayName}
			</span>
			{planBadge}
			<HiChevronUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
		</button>
	);
}
