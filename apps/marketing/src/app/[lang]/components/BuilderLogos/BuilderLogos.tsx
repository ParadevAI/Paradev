import { Trans } from "@lingui/react/macro";
import Image from "next/image";
import { CLIENT_LOGOS } from "@/lib/client-logos";

const logos = CLIENT_LOGOS.filter(({ name }) =>
	["wix", "mistral", "microsoft", "monday", "ramp", "adobe"].includes(name),
);

export function BuilderLogos() {
	return (
		<section className="mx-auto flex w-full max-w-7xl flex-col items-center gap-7 border-b border-border px-6 py-12 sm:px-8 lg:flex-row lg:gap-12">
			<h2 className="max-w-56 shrink-0 text-center text-xl text-muted-foreground lg:text-left">
				<Trans>Trusted by builders from</Trans>
			</h2>
			<div className="grid w-full grid-cols-3 items-center justify-items-center gap-x-6 gap-y-8 opacity-75 sm:grid-cols-6">
				{logos.map(({ name, logo, label, height }) => (
					<div key={name} className="relative w-full" style={{ height }}>
						<Image
							src={logo}
							alt={label}
							fill
							unoptimized
							className="object-contain brightness-0"
						/>
					</div>
				))}
			</div>
		</section>
	);
}
