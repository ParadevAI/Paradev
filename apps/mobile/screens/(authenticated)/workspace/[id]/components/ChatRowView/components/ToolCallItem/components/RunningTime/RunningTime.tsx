import { useLingui } from "@lingui/react/macro";
import { useEffect, useState } from "react";
import { Text } from "@/components/ui/text";

function secondsSince(startedAtMs: number): number {
	return Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
}

export function RunningTime({ startedAtMs }: { startedAtMs: number }) {
	const { t } = useLingui();
	const [seconds, setSeconds] = useState(() => secondsSince(startedAtMs));

	useEffect(() => {
		const update = () => setSeconds(secondsSince(startedAtMs));
		update();
		const timer = setInterval(update, 1000);
		return () => clearInterval(timer);
	}, [startedAtMs]);

	const minutes = Math.floor(seconds / 60);
	const rest = seconds % 60;
	return (
		<Text
			className="text-xs text-muted-foreground"
			style={{ fontVariant: ["tabular-nums"] }}
		>
			{minutes > 0
				? t({ message: `${minutes}m ${rest}s` })
				: t({ message: `${seconds}s` })}
		</Text>
	);
}
