"use client";

import { Trans } from "@lingui/react/macro";
import { type ReactNode, useId } from "react";
import {
	InputGroup,
	InputGroupAddon,
	InputGroupInput,
	InputGroupText,
} from "../../../../../ui/input-group";
import { Label } from "../../../../../ui/label";

interface DollarFieldProps {
	label: ReactNode;
	aside?: ReactNode;
	text: string;
	onTextChange: (text: string) => void;
	onBlur: () => void;
	autoFocus?: boolean;
	disabled?: boolean;
	minimum: string;
	maximum: string;
	invalid: boolean;
}

const NUMBER_INPUT_CLASS =
	"[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

export function DollarField({
	label,
	aside,
	text,
	onTextChange,
	onBlur,
	autoFocus,
	disabled,
	minimum,
	maximum,
	invalid,
}: DollarFieldProps) {
	const inputId = useId();
	return (
		<div className="space-y-2">
			<div className="flex items-baseline justify-between gap-4 text-sm">
				<Label htmlFor={inputId}>{label}</Label>
				{aside}
			</div>
			<InputGroup>
				<InputGroupAddon>
					<InputGroupText>$</InputGroupText>
				</InputGroupAddon>
				<InputGroupInput
					id={inputId}
					className={NUMBER_INPUT_CLASS}
					type="number"
					inputMode="decimal"
					step={0.01}
					autoFocus={autoFocus}
					disabled={disabled}
					value={text}
					onChange={(event) => onTextChange(event.target.value)}
					onBlur={onBlur}
					aria-invalid={invalid}
				/>
			</InputGroup>
			{invalid && (
				<p className="text-sm text-destructive">
					<Trans>
						Enter an amount from {minimum} to {maximum}.
					</Trans>
				</p>
			)}
		</div>
	);
}
