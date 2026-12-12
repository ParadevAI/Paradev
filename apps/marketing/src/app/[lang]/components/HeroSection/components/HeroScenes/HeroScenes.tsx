import { useLingui } from "@lingui/react/macro";
import { Factory, Sprout } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import styles from "./HeroScenes.module.css";

type Scene = "factory" | "garden";

export function HeroScenes() {
	const { t } = useLingui();
	const [scene, setScene] = useState<Scene>("factory");
	const [classic, setClassic] = useState(false);

	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		setScene(params.get("scene") === "garden" ? "garden" : "factory");
		setClassic(params.get("art") === "classic");
	}, []);

	function selectScene(next: Scene) {
		setScene(next);
		const url = new URL(window.location.href);
		url.searchParams.set("scene", next);
		window.history.replaceState(null, "", url);
	}

	const scenes = {
		factory: {
			label: t({ message: "Factory" }),
			art: t({
				message: "A robot arm assembles an agent on a winding conveyor.",
			}),
			icon: Factory,
			color: "text-[#c45519]",
			part: "clamp",
			width: 128,
			height: 88,
		},
		garden: {
			label: t({ message: "Garden" }),
			art: classic
				? t({
						message:
							"A gardener waters sprouting agents between two looping waterfalls.",
					})
				: t({
						message:
							"A cloud of blocks waters sprouting agents between two looping waterfalls.",
					}),
			icon: Sprout,
			color: "text-[#24864e]",
			part: "rain",
			width: 152,
			height: 84,
		},
	};
	const { art, part, width, height } = scenes[scene];

	return (
		<div className="relative flex flex-col gap-4 pt-7 lg:pt-6">
			<div className="pointer-events-none mx-auto flex w-full max-w-7xl justify-center px-5 sm:px-8 lg:absolute lg:inset-x-0 lg:bottom-full lg:justify-end">
				<fieldset
					className="site-segments pointer-events-auto"
					aria-label={t({ message: "Theme" })}
				>
					{(["factory", "garden"] as const).map((key) => {
						const { label, icon: Icon, color } = scenes[key];
						return (
							<button
								key={key}
								type="button"
								className="site-segment px-3 max-lg:min-h-11"
								aria-pressed={key === scene}
								onClick={() => selectScene(key)}
							>
								<Icon
									aria-hidden
									className={`size-4 ${scene === key ? color : ""}`}
								/>
								{label}
							</button>
						);
					})}
				</fieldset>
			</div>
			<div className="pointer-events-none flex items-center overflow-hidden select-none max-lg:-order-1 max-sm:aspect-[400/269]">
				<div
					className={`relative left-1/2 shrink-0 -translate-x-1/2 sm:w-[146%] lg:w-full ${scene === "factory" ? "max-sm:w-[208%] max-sm:-translate-x-[54%]" : "max-sm:w-[234%]"}`}
				>
					<Image
						src={`/vision/blocks/${scene}.${classic ? "svg" : "webp"}`}
						alt={art}
						width={1600}
						height={460}
						loading="eager"
						fetchPriority="high"
						unoptimized
						className="block h-auto w-full"
					/>
					{!classic && (
						<Image
							key={part}
							src={`/vision/blocks/${part}.webp`}
							alt=""
							width={width}
							height={height}
							loading="eager"
							unoptimized
							className={`absolute h-auto ${styles[part]}`}
						/>
					)}
				</div>
			</div>
		</div>
	);
}
