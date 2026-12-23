import {
	formatElapsed,
	useElapsedSeconds,
} from "../../hooks/useElapsedSeconds";

interface ElapsedTimeProps {
	since: number | undefined;
	format?: (seconds: number) => string;
}

export function ElapsedTime({
	since,
	format = formatElapsed,
}: ElapsedTimeProps) {
	const seconds = useElapsedSeconds(since);
	return (
		<span className="font-mono text-[11px] tabular-nums text-muted-foreground/80">
			{format(seconds)}
		</span>
	);
}
