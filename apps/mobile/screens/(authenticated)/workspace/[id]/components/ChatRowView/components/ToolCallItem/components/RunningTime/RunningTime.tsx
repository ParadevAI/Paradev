import { formatElapsed } from "@superset/i18n/format";
import { useEffect, useState } from "react";
import { Text } from "@/components/ui/text";

export function RunningTime({ startedAtMs }: { startedAtMs: number }) {
	const [now, setNow] = useState(() => Date.now());

	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, []);

	return (
		<Text
			className="text-xs text-muted-foreground"
			style={{ fontVariant: ["tabular-nums"] }}
		>
			{formatElapsed(startedAtMs, now)}
		</Text>
	);
}
