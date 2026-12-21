import { useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { LuSquare } from "react-icons/lu";

interface StopTurnButtonProps {
	/** The Dev's name, for the button's accessible name. */
	name: string;
	/** Stops the Dev's turn; the working line goes when the turn ends. Rejects when the stop was refused. */
	onStop: () => Promise<void>;
}

/** Stops a Dev's turn. It stays off after a click until the turn ends, or comes back when the stop failed. */
export function StopTurnButton({ name, onStop }: StopTurnButtonProps) {
	const { t } = useLingui();
	const [stopping, setStopping] = useState(false);
	return (
		<Button
			type="button"
			variant="ghost"
			size="xs"
			className="-my-1 text-muted-foreground"
			disabled={stopping}
			aria-label={name ? t({ message: `Stop ${name}` }) : undefined}
			onClick={() => {
				setStopping(true);
				onStop().catch(() => setStopping(false));
			}}
		>
			<LuSquare aria-hidden="true" className="size-3 fill-current" />
			{stopping ? t({ message: "Stopping…" }) : t({ message: "Stop" })}
		</Button>
	);
}
