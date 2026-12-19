type Point = readonly [number, number];

type Segment =
	| { kind: "line"; from: Point; to: Point }
	| {
			kind: "arc";
			from: Point;
			to: Point;
			radius: number;
			sweep: 0 | 1;
	  };

interface MeasuredSegment {
	segment: Segment;
	start: number;
	length: number;
	center: Point;
	startAngle: number;
	sweepAngle: number;
}

const CLOUD_SEGMENTS: Segment[] = [
	{ kind: "line", from: [4.5, 12.5], to: [11.5, 12.5] },
	{ kind: "arc", from: [11.5, 12.5], to: [11.9, 6.53], radius: 3, sweep: 0 },
	{ kind: "arc", from: [11.9, 6.53], to: [4.2, 7.6], radius: 4, sweep: 0 },
	{ kind: "arc", from: [4.2, 7.6], to: [4.5, 12.5], radius: 2.5, sweep: 0 },
];

const round = (value: number) => Number(value.toFixed(3));
const formatPoint = ([x, y]: Point) => `${round(x)} ${round(y)}`;

export const CLOUD_OUTLINE = `M${formatPoint(CLOUD_SEGMENTS[0].from)}${CLOUD_SEGMENTS.map(
	(segment) =>
		segment.kind === "line"
			? `L${formatPoint(segment.to)}`
			: `A${segment.radius} ${segment.radius} 0 0 ${segment.sweep} ${formatPoint(segment.to)}`,
).join("")}Z`;

function arcCenter(
	[x1, y1]: Point,
	[x2, y2]: Point,
	radius: number,
	sweep: 0 | 1,
): Point {
	const hx = (x1 - x2) / 2;
	const hy = (y1 - y2) / 2;
	const factor = Math.sqrt(Math.max(0, radius ** 2 / (hx ** 2 + hy ** 2) - 1));
	const sign = sweep === 0 ? -1 : 1;
	return [
		sign * factor * hy + (x1 + x2) / 2,
		-sign * factor * hx + (y1 + y2) / 2,
	];
}

function measure(segments: Segment[]): MeasuredSegment[] {
	let start = 0;
	return segments.map((segment) => {
		if (segment.kind === "line") {
			const length = Math.hypot(
				segment.to[0] - segment.from[0],
				segment.to[1] - segment.from[1],
			);
			const measured = {
				segment,
				start,
				length,
				center: segment.from,
				startAngle: 0,
				sweepAngle: 0,
			};
			start += length;
			return measured;
		}
		const center = arcCenter(
			segment.from,
			segment.to,
			segment.radius,
			segment.sweep,
		);
		const startAngle = Math.atan2(
			segment.from[1] - center[1],
			segment.from[0] - center[0],
		);
		let sweepAngle =
			Math.atan2(segment.to[1] - center[1], segment.to[0] - center[0]) -
			startAngle;
		if (segment.sweep === 0 && sweepAngle > 0) sweepAngle -= 2 * Math.PI;
		if (segment.sweep === 1 && sweepAngle < 0) sweepAngle += 2 * Math.PI;
		const length = segment.radius * Math.abs(sweepAngle);
		const measured = { segment, start, length, center, startAngle, sweepAngle };
		start += length;
		return measured;
	});
}

function pointAt(measured: MeasuredSegment, distance: number): Point {
	const t = (distance - measured.start) / measured.length;
	const { segment } = measured;
	if (segment.kind === "line") {
		return [
			segment.from[0] + (segment.to[0] - segment.from[0]) * t,
			segment.from[1] + (segment.to[1] - segment.from[1]) * t,
		];
	}
	const angle = measured.startAngle + measured.sweepAngle * t;
	return [
		measured.center[0] + segment.radius * Math.cos(angle),
		measured.center[1] + segment.radius * Math.sin(angle),
	];
}

function shift([x, y]: Point, dx: number): Point {
	return [x + dx, y];
}

/** One subpath that covers the outline from `from` to `to`, in user units along the path. */
function arcSubpath(
	measured: MeasuredSegment[],
	total: number,
	from: number,
	to: number,
	dx: number,
): string {
	let path = "";
	for (const lap of [0, total]) {
		for (const part of measured) {
			const partStart = part.start + lap;
			const partEnd = partStart + part.length;
			const start = Math.max(from, partStart);
			const end = Math.min(to, partEnd);
			if (end <= start) continue;
			const local = { ...part, start: partStart };
			if (!path) path = `M${formatPoint(shift(pointAt(local, start), dx))}`;
			const target = formatPoint(shift(pointAt(local, end), dx));
			if (part.segment.kind === "line") {
				path += `L${target}`;
				continue;
			}
			const sweepAngle = (part.sweepAngle * (end - start)) / part.length;
			const large = Math.abs(sweepAngle) > Math.PI ? 1 : 0;
			path += `A${part.segment.radius} ${part.segment.radius} 0 ${large} ${part.segment.sweep} ${target}`;
		}
	}
	return path;
}

/**
 * Every position of a dash of `dashFraction` of the outline, one per frame, with frame `i`
 * moved right by `i * frameWidth`. Stepping a transform over this strip draws the same dash
 * that `stroke-dashoffset` would, without a repaint on each frame.
 */
export function buildCloudArcFrames({
	frames,
	frameWidth,
	dashFraction,
}: {
	frames: number;
	frameWidth: number;
	dashFraction: number;
}): string {
	const measured = measure(CLOUD_SEGMENTS);
	const total = measured.reduce((sum, part) => sum + part.length, 0);
	return Array.from({ length: frames }, (_, index) => {
		const from = (total * index) / frames;
		return arcSubpath(
			measured,
			total,
			from,
			from + total * dashFraction,
			index * frameWidth,
		);
	}).join("");
}
