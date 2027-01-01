import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CLIENT_LOGOS } from "@/lib/client-logos";

const LOGOS = CLIENT_LOGOS.filter(({ name }) =>
	["mistral", "microsoft", "datadog", "ramp", "adobe", "nvidia"].includes(name),
);

export function BuilderLogos() {
	return (
		<section className="mx-auto w-full max-w-6xl px-6 py-16 sm:py-24 lg:py-32">
			<h2 className="text-center text-sm text-muted-foreground">
				<Trans>Trusted by builders from</Trans>
			</h2>
			<div className="mt-6 grid grid-cols-2 items-center justify-items-center gap-x-6 gap-y-4 opacity-85 sm:grid-cols-3 lg:grid-cols-6">
				{LOGOS.map(({ name, logo, label, height }) => (
					<Image
						key={name}
						src={logo}
						alt={label}
						width={160}
						height={height}
						className="w-auto max-w-full object-contain brightness-0 invert"
						style={{ height }}
						unoptimized
					/>
				))}
			</div>
		</section>
	);
}
