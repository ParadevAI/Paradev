import { BRAND } from "@superset/shared/brand";
import Image from "next/image";
import styles from "./ParadevLogo.module.css";

export function ParadevLogo() {
	return (
		<span className="inline-flex items-center gap-1.5 text-xl font-[550] leading-none tracking-[-0.055em] text-ink">
			<span className={styles.mark}>
				<Image src="/vision/paradev-block.svg" alt="" width={27} height={27} />
			</span>
			{BRAND.NAME}
		</span>
	);
}
