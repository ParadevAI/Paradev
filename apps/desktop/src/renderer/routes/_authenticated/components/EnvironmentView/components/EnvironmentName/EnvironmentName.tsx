import { Input } from "@superset/ui/input";
import { type KeyboardEvent, useState } from "react";
import { ENVIRONMENT_NAME_MAX_LENGTH } from "./constants";

interface EnvironmentNameProps {
	id: string;
	name: string;
	disabled: boolean;
	onRename: (name: string) => Promise<unknown>;
}

export function EnvironmentName({
	id,
	name,
	disabled,
	onRename,
}: EnvironmentNameProps) {
	const [draft, setDraft] = useState(name);

	const commit = () => {
		const next = draft.trim();
		if (!next || next === name) {
			setDraft(name);
			return;
		}
		setDraft(next);
		onRename(next).catch(() => setDraft(name));
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Enter") {
			event.preventDefault();
			event.currentTarget.blur();
		} else if (event.key === "Escape" && draft !== name) {
			event.preventDefault();
			event.stopPropagation();
			setDraft(name);
		}
	};

	return (
		<Input
			className="h-10 w-full px-3"
			disabled={disabled}
			id={id}
			maxLength={ENVIRONMENT_NAME_MAX_LENGTH}
			onBlur={commit}
			onChange={(event) => setDraft(event.target.value)}
			onKeyDown={handleKeyDown}
			value={draft}
			variant="ghost"
		/>
	);
}
