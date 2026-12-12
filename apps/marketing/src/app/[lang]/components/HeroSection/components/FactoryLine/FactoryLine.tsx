import Image from "next/image";
import styles from "./FactoryLine.module.css";

export function FactoryLine() {
	return (
		<div
			aria-hidden
			className="pointer-events-none mt-6 overflow-hidden select-none sm:mt-3"
		>
			<div className="relative left-1/2 grid w-[110%] min-w-[50rem] -translate-x-1/2 max-sm:w-[232%] max-sm:min-w-0 max-sm:-translate-x-[49%]">
				{["lime", "mint", "pine"].map((lane) => (
					<Image
						key={lane}
						src={`/vision/factory-${lane}.webp`}
						alt=""
						width={3520}
						height={880}
						loading="eager"
						unoptimized
						className={`col-start-1 row-start-1 w-full ${styles.track}`}
					/>
				))}
			</div>
		</div>
	);
}
