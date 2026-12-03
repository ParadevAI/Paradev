import type { ComponentProps, ComponentType } from "react";
import { cn } from "../../lib/utils";

interface SpinningIconProps extends Omit<ComponentProps<"span">, "children"> {
	icon: ComponentType<{
		className?: string;
		strokeWidth?: number | string;
		"aria-hidden"?: boolean;
	}>;
	strokeWidth?: number | string;
}

const WIDTH_CLASS = /(^|[\s:])(size|w)-/;
const HEIGHT_CLASS = /(^|[\s:])(size|h)-/;

export function SpinningIcon({
	icon: Icon,
	strokeWidth,
	className,
	role,
	...props
}: SpinningIconProps) {
	const named =
		props["aria-label"] !== undefined || props["aria-labelledby"] !== undefined;
	const hasWidth = WIDTH_CLASS.test(className ?? "");
	const hasHeight = HEIGHT_CLASS.test(className ?? "");
	return (
		<span
			data-slot="spinning-icon"
			role={role ?? (named ? "img" : undefined)}
			className={cn("block shrink-0", !hasWidth && "w-fit", className)}
			{...props}
		>
			<Icon
				// Parents such as menu items color an svg that has no text-* class.
				className={cn(
					hasWidth && hasHeight
						? "size-full"
						: [hasWidth && "w-full", hasHeight && "h-full"],
					className?.includes("text-") && "text-current",
				)}
				// react-icons drops its own stroke-width when it gets undefined.
				{...(strokeWidth === undefined ? {} : { strokeWidth })}
				{...(named || role ? { "aria-hidden": true } : {})}
			/>
		</span>
	);
}
