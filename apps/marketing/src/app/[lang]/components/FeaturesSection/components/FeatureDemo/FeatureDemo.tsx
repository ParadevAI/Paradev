import type { ReactNode } from "react";

interface FeatureDemoProps {
	children: ReactNode;
	className?: string;
	fitContent?: boolean;
}

export function FeatureDemo({
	children,
	className = "",
	fitContent = false,
}: FeatureDemoProps) {
	return (
		<div
			className={`relative flex w-full items-center overflow-hidden ${fitContent ? "" : "min-h-[300px] lg:min-h-0"} ${className}`}
		>
			<div className="flex w-full items-center justify-center p-3 sm:p-8">
				{children}
			</div>
		</div>
	);
}
