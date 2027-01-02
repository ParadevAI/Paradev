import { useEffect, useState } from "react";
import { MODIFIERS } from "../../bindings";

export function useHeldModifiers(): string {
	const [held, setHeld] = useState("");

	useEffect(() => {
		const update = (event: KeyboardEvent) =>
			setHeld(MODIFIERS.filter((name) => event[`${name}Key`]).join("+"));
		const reset = () => setHeld("");
		window.addEventListener("keydown", update);
		window.addEventListener("keyup", update);
		window.addEventListener("blur", reset);
		return () => {
			window.removeEventListener("keydown", update);
			window.removeEventListener("keyup", update);
			window.removeEventListener("blur", reset);
		};
	}, []);

	return held;
}
