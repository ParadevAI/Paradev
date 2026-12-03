import type { ComponentProps, ComponentType } from "react";
import { cn } from "../../lib/utils";

interface SpinningIconProps extends Omit<ComponentProps<"span">, "children"> {
	icon: ComponentType<{ className?: string; strokeWidth?: number | string }>;
	strokeWidth?: number | string;
}

export function SpinningIcon({
	icon: Icon,
	strokeWidth,
	className,
	...props
}: SpinningIconProps) {
	return (
		<span
			data-slot="spinning-icon"
			className={cn("block shrink-0", className)}
			{...props}
		>
			<Icon
				// Parents such as menu items color an svg that has no text-* class.
				className={cn(
					"size-full",
					className?.includes("text-") && "text-current",
				)}
				// react-icons drops its own stroke-width when it gets undefined.
				{...(strokeWidth === undefined ? {} : { strokeWidth })}
			/>
		</span>
	);
}
