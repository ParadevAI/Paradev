import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import { type CSSProperties, useState } from "react";
import {
	type Binding,
	type Keymap,
	type Modifier,
	SPOKEN_MODIFIERS,
} from "../../bindings";
import { keyRows } from "./keyRows";

interface KeyboardProps {
	keymap: Keymap;
	bindings: Map<string, Binding>;
	layer: string;
	lastKey?: string;
	onPress: (key: string) => void;
	onModifier: (modifier: Modifier) => void;
}

export function Keyboard({
	keymap,
	bindings,
	layer,
	lastKey,
	onPress,
	onModifier,
}: KeyboardProps) {
	const { t } = useLingui();
	const [focusedKey, setFocusedKey] = useState("");
	const modifiers = layer.split("+");
	const digits = bindings.get("1");
	const digitsLabel = digits?.coversDigits ? digits.label : undefined;
	const tabStop = bindings.has(focusedKey)
		? focusedKey
		: bindings.keys().next().value;

	return (
		<div className="mb-3 grid touch-manipulation select-none gap-px border-(color:--tty-line) border-y bg-(color:--tty-line)">
			{keyRows(keymap).map((row, rowIndex) => (
				<div
					key={row[0]?.id}
					className="relative grid grid-cols-11 gap-px sm:grid-cols-60"
				>
					{row.map(({ id, cap, width, phoneWidth, modifier }) => {
						const binding = bindings.get(id);
						const held = modifier !== undefined && modifiers.includes(modifier);
						const shared = {
							style: {
								"--width": width,
								"--phone-width": phoneWidth,
							} as CSSProperties,
							className: cn(
								"col-span-(--phone-width) flex h-10 min-w-0 flex-col items-start px-2 pt-2 text-left text-xs leading-none outline-none sm:col-span-(--width) sm:h-11 xl:h-[4.25rem] xl:px-2.5 xl:pt-2.5",
								!phoneWidth && "max-sm:hidden",
								binding
									? "bg-(color:--tty-raised) text-foreground transition-colors hover:bg-(color:--tty-hover) focus-visible:bg-foreground focus-visible:text-background active:bg-brand active:text-black"
									: "bg-background text-foreground/50",
								modifier &&
									"text-(color:--tty-dim) hover:bg-(color:--tty-hover) focus-visible:bg-foreground focus-visible:text-background",
								held && "bg-brand text-black hover:bg-brand",
								binding && id === lastKey && "bg-(color:--tty-hover)",
							),
						};

						if (modifier) {
							return (
								<button
									key={id}
									type="button"
									data-key={id}
									tabIndex={-1}
									aria-label={SPOKEN_MODIFIERS[keymap][modifier]}
									aria-pressed={held}
									onClick={() => onModifier(modifier)}
									{...shared}
								>
									{cap}
								</button>
							);
						}
						if (!binding) {
							return (
								<div key={id} aria-hidden="true" {...shared}>
									{cap}
								</div>
							);
						}
						return (
							<button
								key={id}
								type="button"
								data-key={id}
								tabIndex={id === tabStop ? 0 : -1}
								onFocus={() => setFocusedKey(id)}
								onClick={() => onPress(id)}
								{...shared}
							>
								<span className="text-brand-light in-focus-visible:text-inherit in-active:text-inherit">
									{cap}
								</span>
								<span
									className={cn(
										"sr-only",
										!binding.coversDigits &&
											"hyphens-auto text-[0.6875rem] leading-[1.15] tracking-[-0.03em] [overflow-wrap:anywhere] xl:not-sr-only xl:mt-1.5 xl:line-clamp-3",
									)}
								>
									{t(binding.label)}
								</span>
							</button>
						);
					})}
					{rowIndex === 0 && digitsLabel && (
						<div
							aria-hidden="true"
							className="pointer-events-none absolute bottom-2.5 left-[calc(100%*4/60)] hidden w-[calc(100%*36/60)] items-center px-2.5 text-[0.6875rem] text-foreground leading-none tracking-[-0.03em] xl:flex"
						>
							<span className="h-1.5 flex-1 border-foreground/40 border-b border-l" />
							<span className="bg-(color:--tty-raised) px-3">
								{t(digitsLabel)}
							</span>
							<span className="h-1.5 flex-1 border-foreground/40 border-r border-b" />
						</div>
					)}
				</div>
			))}
		</div>
	);
}
