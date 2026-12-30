"use client";

import type { ReactNode } from "react";

interface PillTabsProps<T extends string> {
	accent?: string;
	label: string;
	value: T | null;
	options: ReadonlyArray<{ id: T; label: string }>;
	onChange: (id: T) => void;
	children?: ReactNode;
}

export function PillTabs<T extends string>({
	accent,
	label,
	value,
	options,
	onChange,
	children,
}: PillTabsProps<T>) {
	return (
		<div
			className="site-segments max-w-full flex-wrap items-center"
			role="tablist"
			aria-label={label}
		>
			{options.map((option) => {
				const active = option.id === value;
				return (
					<button
						key={option.id}
						type="button"
						role="tab"
						aria-selected={active}
						onClick={() => onChange(option.id)}
						className="site-segment"
						style={
							active && accent
								? {
										boxShadow: `inset 0 0 0 1px rgba(${accent},0.28)`,
										color: `rgb(${accent})`,
										background: `rgba(${accent},0.06)`,
									}
								: undefined
						}
					>
						{option.label}
					</button>
				);
			})}
			{children}
		</div>
	);
}
