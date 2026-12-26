"use client";

import { Trans } from "@lingui/react/macro";
import { Badge } from "@superset/ui/badge";
import { cn } from "@superset/ui/utils";
import Link from "next/link";
import { type MouseEvent, type ReactNode, useRef, useState } from "react";

export interface IntegrationCardProps {
	id: string;
	name: string;
	description: string;
	category: string;
	icon: ReactNode;
	accentColor: string;
	disabled?: boolean;
	onClick?: () => void;
}

export function IntegrationCard({
	id,
	name,
	description,
	category,
	icon,
	accentColor,
	disabled = false,
	onClick,
}: IntegrationCardProps) {
	const cardRef = useRef<HTMLDivElement>(null);
	const [mousePosition, setMousePosition] = useState<{
		x: number;
		y: number;
	} | null>(null);
	const [isPointerInside, setIsPointerInside] = useState(false);

	const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
		if (!cardRef.current) return;
		const rect = cardRef.current.getBoundingClientRect();
		setMousePosition({
			x: e.clientX - rect.left,
			y: e.clientY - rect.top,
		});
		setIsPointerInside(true);
	};

	const card = (
		// biome-ignore lint/a11y/noStaticElementInteractions: Mouse events are for visual spotlight effect only
		<div
			ref={cardRef}
			onMouseMove={disabled ? undefined : handleMouseMove}
			onMouseLeave={disabled ? undefined : () => setIsPointerInside(false)}
			className={cn(
				"group relative flex h-full min-h-[200px] flex-col items-center justify-between gap-3 overflow-hidden rounded-lg border p-4 transition-[color,box-shadow,border-color]",
				disabled
					? "cursor-default opacity-50"
					: "cursor-pointer group-focus-visible/card:border-ring group-focus-visible/card:ring-[3px] group-focus-visible/card:ring-ring/50",
			)}
			style={
				{
					"--accent-color": accentColor,
					"--accent-color-20": `${accentColor}33`,
					"--accent-color-50": `${accentColor}80`,
					"--mouse-x": mousePosition ? `${mousePosition.x}px` : "50%",
					"--mouse-y": mousePosition ? `${mousePosition.y}px` : "50%",
				} as React.CSSProperties
			}
		>
			{/* Spotlight effect */}
			{!disabled && (
				<div
					className={cn(
						"pointer-events-none absolute inset-0 z-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible/card:opacity-100",
						!isPointerInside &&
							"group-focus-visible/card:[--mouse-x:50%] group-focus-visible/card:[--mouse-y:50%]",
					)}
					style={{
						background:
							"radial-gradient(560px circle at var(--mouse-x) var(--mouse-y), var(--accent-color-50), transparent 40%)",
					}}
				/>
			)}

			{/* Top: Category badge + Coming Soon */}
			<div className="relative z-10 flex w-full flex-row items-center justify-between">
				<Badge variant="secondary">{category}</Badge>
				{disabled && (
					<Badge variant="outline">
						<Trans>Coming Soon</Trans>
					</Badge>
				)}
			</div>

			{/* Middle: Icon + Name */}
			<div className="relative z-10 flex flex-col items-center gap-2">
				<div
					className={cn(
						"flex size-14 items-center justify-center rounded-full border-2 border-(--icon-border) p-2 shadow-(--icon-shadow) transition-all duration-300",
						disabled
							? "grayscale"
							: "group-hover:border-(--accent-color) group-hover:shadow-(--icon-shadow-active) group-focus-visible/card:border-(--accent-color) group-focus-visible/card:shadow-(--icon-shadow-active)",
					)}
					style={
						{
							"--icon-border": `${accentColor}99`,
							"--icon-shadow": "inset 0 0 10px var(--accent-color-20)",
							"--icon-shadow-active":
								"0 0 20px var(--accent-color-50), inset 0 0 15px var(--accent-color-20)",
							backgroundColor: disabled ? "transparent" : `${accentColor}1a`,
						} as React.CSSProperties
					}
				>
					{icon}
				</div>
				<strong className="text-base">{name}</strong>
			</div>

			{/* Bottom: Description */}
			<p className="relative z-10 min-h-[2.6em] w-full text-sm leading-[1.3em] text-foreground/80">
				{description}
			</p>
		</div>
	);

	if (disabled) {
		return card;
	}

	if (onClick) {
		return (
			<button
				type="button"
				onClick={onClick}
				className="group/card h-full w-full rounded-lg text-left outline-none"
			>
				{card}
			</button>
		);
	}

	return (
		<Link
			href={`/integrations/${id}`}
			className="group/card block h-full rounded-lg outline-none"
		>
			{card}
		</Link>
	);
}
