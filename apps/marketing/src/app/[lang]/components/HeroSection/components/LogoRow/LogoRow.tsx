import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { LOGOS } from "./constants";

const LOGO_SCALE = 0.78;

export function LogoRow() {
	return (
		<div>
			<p className="text-muted-foreground text-sm">
				<Trans>Trusted by builders from</Trans>
			</p>
			<ul className="mt-2 flex max-h-20 flex-wrap items-center gap-x-7 overflow-hidden xl:justify-between xl:gap-x-4">
				{LOGOS.map((client) => {
					const height = client.height * LOGO_SCALE;
					const width = height * client.aspectRatio;
					return (
						<li key={client.name} className="flex h-10 items-center">
							<Image
								src={client.logo}
								alt={client.label}
								width={Math.round(width)}
								height={Math.round(height)}
								className={`max-w-none object-contain opacity-80 ${client.invert === false ? "" : "brightness-0 grayscale invert"}`}
								style={{
									height,
									width,
									borderRadius: client.borderRadius ?? 0,
									marginTop: (client.marginTop ?? 0) * LOGO_SCALE,
								}}
								unoptimized
							/>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
