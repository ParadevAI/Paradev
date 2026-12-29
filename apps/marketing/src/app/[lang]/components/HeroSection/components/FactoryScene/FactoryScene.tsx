import { useLingui } from "@lingui/react/macro";
import { formatNumber } from "@superset/i18n/format";
import { useInView } from "framer-motion";
import { Pause, Play } from "lucide-react";
import Image from "next/image";
import { useRef, useState } from "react";
import styles from "./FactoryScene.module.css";

export function FactoryScene() {
	const { t, i18n } = useLingui();
	const stage = useRef<HTMLDivElement>(null);
	const visible = useInView(stage, { initial: true });
	const [paused, setPaused] = useState(false);
	const [fast, setFast] = useState(false);
	const playbackLabel = paused
		? t({ message: "Play the animation" })
		: t({ message: "Pause the animation" });
	const rate = `${formatNumber(fast ? 2 : 1, {}, i18n.locale)}×`;
	const speedLabel = `${t({ message: "Speed" })} ${rate}`;

	function changeSpeed() {
		for (const animation of stage.current?.getAnimations({ subtree: true }) ??
			[]) {
			animation.updatePlaybackRate(fast ? 1 : 2);
		}
		setFast(!fast);
	}

	return (
		<div className="relative mt-7 flex items-center overflow-hidden select-none lg:mt-6">
			<div
				ref={stage}
				className="relative left-1/2 w-[208%] shrink-0 -translate-x-[54%] sm:w-[146%] sm:-translate-x-1/2 lg:w-full"
			>
				<Image
					src="/vision/blocks/assembly.webp"
					alt={t({
						message: "A robot arm assembles an agent on a winding conveyor.",
					})}
					width={1600}
					height={460}
					loading="eager"
					fetchPriority="high"
					unoptimized
					className="pointer-events-none block h-auto w-full"
				/>
				<div
					className={styles.parts}
					aria-hidden
					data-paused={paused || !visible}
				>
					<span className={styles.steam} />
					<span className={styles.crate} />
					<span className={styles.outbound} />
					<span className={styles.body} />
					<span className={styles.head} />
					<span className={styles.clamp} />
					<span className={styles.blueGear} />
					<span className={styles.whiteGear} />
					<span className={styles.yellowGear} />
					<span className={styles.smallGear} />
					<span className={styles.operator} />
					<span className={styles.inspector} />
					<span className={styles.technician} />
					<span className={styles.supervisor} />
					<span className={styles.packer} />
				</div>
			</div>
			<div className="pointer-events-none absolute inset-x-0 bottom-0 mx-auto flex max-w-7xl justify-end px-5 sm:px-8 motion-reduce:hidden">
				<div className="pointer-events-auto flex items-center rounded-xl border border-border bg-card/95 p-0.5 shadow-xs">
					<button
						type="button"
						onClick={changeSpeed}
						aria-label={speedLabel}
						title={speedLabel}
						aria-pressed={fast}
						className="grid h-8 w-10 place-content-center rounded-[9px] text-sm font-medium tabular-nums transition-colors hover:bg-muted focus-visible:outline-brand aria-pressed:text-brand pointer-coarse:size-10"
					>
						{rate}
					</button>
					<span className="h-3.5 w-px bg-border" />
					<button
						type="button"
						onClick={() => setPaused(!paused)}
						title={playbackLabel}
						aria-label={playbackLabel}
						className="grid size-8 place-content-center rounded-[9px] transition-colors hover:bg-muted focus-visible:outline-brand pointer-coarse:size-10"
					>
						{paused ? (
							<Play aria-hidden className="size-3.5 fill-current" />
						) : (
							<Pause aria-hidden className="size-3.5 fill-current" />
						)}
					</button>
				</div>
			</div>
		</div>
	);
}
