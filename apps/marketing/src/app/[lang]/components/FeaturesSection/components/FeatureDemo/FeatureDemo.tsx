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
			className={`relative w-full overflow-hidden ${fitContent ? "" : "min-h-[300px] lg:min-h-0"} ${className}`}
		>
			{/* Soft ember glow behind the demo window, same stage lighting as the hero */}
			<div
				className="pointer-events-none absolute inset-0"
				style={{
					background:
						"radial-gradient(ellipse 48% 38% at 50% 40%, rgba(232,128,74,0.02), transparent 72%)",
				}}
			/>
			<div className="relative z-10 flex h-full w-full items-center justify-center p-4 sm:p-6">
				{children}
			</div>
		</div>
	);
}
