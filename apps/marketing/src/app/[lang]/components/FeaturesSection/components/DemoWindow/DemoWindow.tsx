"use client";

import { m } from "framer-motion";
import type { ReactNode, Ref } from "react";

interface DemoWindowProps {
	windowRef: Ref<HTMLDivElement>;
	inView: boolean;
	children: ReactNode;
	className?: string;
}

export function DemoWindow({
	windowRef,
	inView,
	children,
	className = "",
}: DemoWindowProps) {
	return (
		<m.div
			ref={windowRef}
			className={`paper relative flex flex-col overflow-hidden rounded-xl bg-white font-[450] text-[13px] leading-5 ring-1 ring-foreground/10 shadow-[0_2px_4px_#18161e08,0_14px_35px_-14px_#18161e38] [&_svg[fill=none]]:stroke-[1.5] ${className}`}
			initial={{ opacity: 0, y: 20 }}
			animate={inView ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
			transition={{ duration: 0.5 }}
		>
			{children}
		</m.div>
	);
}
