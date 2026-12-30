"use client";

import { Trans } from "@lingui/react/macro";

interface BillingToggleProps {
	isYearly: boolean;
	onChange: (isYearly: boolean) => void;
	maxDiscount: string;
}

export function BillingToggle({
	isYearly,
	onChange,
	maxDiscount,
}: BillingToggleProps) {
	return (
		<div className="site-segments max-w-full">
			<ToggleButton active={!isYearly} onClick={() => onChange(false)}>
				<Trans>Monthly</Trans>
			</ToggleButton>
			<ToggleButton active={isYearly} onClick={() => onChange(true)}>
				<Trans>Yearly</Trans>
				<span className="rounded-md bg-brand/10 px-1.5 py-0.5 text-xs text-brand">
					<Trans>Save up to {maxDiscount}</Trans>
				</span>
			</ToggleButton>
		</div>
	);
}

function ToggleButton({
	active,
	onClick,
	children,
}: {
	active: boolean;
	onClick: () => void;
	children: React.ReactNode;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-pressed={active}
			className="site-segment max-sm:px-2"
		>
			{children}
		</button>
	);
}
