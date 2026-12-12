import { BRAND } from "@superset/shared/brand";
import Image from "next/image";

export function ParadevLogo() {
	return (
		<span className="group/logo inline-flex items-center gap-1.5 text-xl font-[550] leading-none tracking-[-0.055em] text-ink">
			<Image
				src="/vision/paradev.svg"
				alt=""
				width={27}
				height={27}
				className="motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover/logo:-rotate-6 motion-safe:group-hover/logo:-translate-y-0.5"
			/>
			{BRAND.NAME}
		</span>
	);
}
