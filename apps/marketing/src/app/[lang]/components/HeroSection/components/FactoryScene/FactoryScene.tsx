import { useLingui } from "@lingui/react/macro";
import Image from "next/image";
import styles from "./FactoryScene.module.css";

export function FactoryScene() {
	const { t } = useLingui();

	return (
		<div className="pointer-events-none mt-7 flex items-center overflow-hidden select-none lg:mt-6">
			<div className="relative left-1/2 w-[208%] shrink-0 -translate-x-[54%] sm:w-[146%] sm:-translate-x-1/2 lg:w-full">
				<Image
					src="/vision/blocks/factory.webp"
					alt={t({
						message: "A robot arm assembles an agent on a winding conveyor.",
					})}
					width={1600}
					height={460}
					loading="eager"
					fetchPriority="high"
					unoptimized
					className="block h-auto w-full"
				/>
				<Image
					src="/vision/blocks/clamp.webp"
					alt=""
					width={128}
					height={88}
					loading="eager"
					unoptimized
					className={styles.clamp}
				/>
			</div>
		</div>
	);
}
