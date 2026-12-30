import type { ReactNode } from "react";

const TONES = {
	ember: "bg-ember/12 text-ember-ink",
	leaf: "bg-leaf/12 text-leaf",
	sky: "bg-[#e2edf5] text-[#1d5f86]",
	stone: "bg-[#efede7] text-[#55544e]",
	ink: "bg-ink text-white",
};

export type TileTone = keyof typeof TONES;

export function IconTile({
	tone = "stone",
	children,
}: {
	tone?: TileTone;
	children: ReactNode;
}) {
	return (
		<span
			className={`grid size-7 shrink-0 place-items-center rounded-lg text-[0.8125rem] ${TONES[tone]}`}
		>
			{children}
		</span>
	);
}
