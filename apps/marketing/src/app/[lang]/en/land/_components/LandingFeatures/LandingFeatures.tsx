"use client";

import { useLingui } from "@lingui/react/macro";
import type { ReactNode } from "react";
import { AutomationsDemo } from "@/app/[lang]/components/FeaturesSection/components/AutomationsDemo";
import { CliDemo } from "@/app/[lang]/components/FeaturesSection/components/CliDemo";
import { FeatureDemo } from "@/app/[lang]/components/FeaturesSection/components/FeatureDemo";
import { ParallelExecutionDemo } from "@/app/[lang]/components/FeaturesSection/components/ParallelExecutionDemo";
import { UniversalCompatibilityDemo } from "@/app/[lang]/components/FeaturesSection/components/UniversalCompatibilityDemo";
import { FEATURES } from "@/app/[lang]/components/FeaturesSection/constants";
import type { FeatureOverlay } from "../../copy";
import { MobileDemo } from "./components/MobileDemo";
import { StoreLinks } from "./components/StoreLinks";

const DEMO_COMPONENTS: Record<string, () => ReactNode> = {
	"agent-independence": UniversalCompatibilityDemo,
	"parallel-execution": ParallelExecutionDemo,
	automations: AutomationsDemo,
	"cli-sdk": CliDemo,
};

const REPLACED_FEATURE: Partial<Record<FeatureOverlay["id"], string>> = {
	linux: "parallel-execution",
};

interface FeatureRow {
	id: string;
	title: string;
	description: string;
	note?: string;
	demo: ReactNode;
	fitContent?: boolean;
	footer?: ReactNode;
}

function overlayRow(overlay: FeatureOverlay): FeatureRow {
	const text = {
		id: overlay.id,
		title: overlay.title,
		description: overlay.description,
		note: overlay.note,
	};
	switch (overlay.id) {
		case "linux":
			return { ...text, demo: <ParallelExecutionDemo /> };
		case "mobile":
			return {
				...text,
				demo: <MobileDemo />,
				fitContent: true,
				footer: <StoreLinks />,
			};
		default: {
			const Demo = DEMO_COMPONENTS[overlay.id];
			return {
				...text,
				demo: Demo && <Demo />,
				fitContent: overlay.id === "agent-independence",
			};
		}
	}
}

export function LandingFeatures({ overlay }: { overlay?: FeatureOverlay }) {
	const { t } = useLingui();

	const replacedId = overlay && (REPLACED_FEATURE[overlay.id] ?? overlay.id);
	const homepageRows: FeatureRow[] = FEATURES.filter(
		(feature) => feature.id !== replacedId,
	).map((feature) => {
		const Demo = DEMO_COMPONENTS[feature.id];
		return {
			id: feature.id,
			title: t(feature.title),
			description: t(feature.description),
			demo: Demo && <Demo />,
			fitContent: feature.id === "agent-independence",
		};
	});
	const rows = overlay ? [overlayRow(overlay), ...homepageRows] : homepageRows;

	return (
		<section id="features" className="relative py-24 sm:py-32">
			<div className="max-w-7xl mx-auto px-6 sm:px-8">
				<div className="space-y-24 sm:space-y-32">
					{rows.map((row, index) => {
						const isReversed = index % 2 === 1;
						return (
							<div
								key={row.id}
								className="grid grid-cols-1 lg:grid-cols-2 gap-12 lg:gap-16 items-center"
							>
								<div
									className={`space-y-6 ${isReversed ? "lg:order-2" : "lg:order-1"}`}
								>
									<h3 className="text-2xl sm:text-3xl font-medium tracking-tight text-foreground">
										{row.title}
									</h3>
									<p className="text-base sm:text-lg text-muted-foreground leading-relaxed max-w-[500px]">
										{row.description}
									</p>
									{row.note && (
										<p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
											{row.note}
										</p>
									)}
									{row.footer}
								</div>

								<div className={`${isReversed ? "lg:order-1" : "lg:order-2"}`}>
									<FeatureDemo fitContent={row.fitContent}>
										{row.demo}
									</FeatureDemo>
								</div>
							</div>
						);
					})}
				</div>
			</div>
		</section>
	);
}
