import type { ReactNode } from "react";

const TONES = {
	fog: "border border-ink bg-fog",
	ink: "bg-ink text-white",
};

export function IconTile({
	tone = "fog",
	children,
}: {
	tone?: keyof typeof TONES;
	children: ReactNode;
}) {
	return (
		<span
			className={`grid size-8 shrink-0 place-items-center text-sm font-medium ${TONES[tone]}`}
		>
			{children}
		</span>
	);
}
