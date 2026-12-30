import type { CSSProperties } from "react";
import styles from "./RangeControl.module.css";

interface RangeControlProps {
	id?: string;
	label: string;
	value: number;
	valueText?: string;
	min: number;
	max: number;
	step: number;
	onChange: (value: number) => void;
	accent?: string;
	className?: string;
}

export function RangeControl({
	id,
	label,
	value,
	valueText,
	min,
	max,
	step,
	onChange,
	accent,
	className = "",
}: RangeControlProps) {
	const intervals = (max - min) / step;
	return (
		<span
			className={`${styles.control} ${className}`}
			style={
				{
					"--progress": (value - min) / (max - min),
					"--slider-color": accent,
					"--tick-spacing": intervals <= 12 ? `${100 / intervals}%` : undefined,
				} as CSSProperties
			}
		>
			<span aria-hidden className={styles.track} />
			<input
				id={id}
				type="range"
				aria-label={label}
				aria-valuetext={valueText}
				min={min}
				max={max}
				step={step}
				value={value}
				onChange={(event) => onChange(event.currentTarget.valueAsNumber)}
			/>
		</span>
	);
}
