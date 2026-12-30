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
	const [savedName, setSavedName] = useState(name);
	const [draft, setDraft] = useState(name);
	const [saving, setSaving] = useState(false);

	if (savedName !== name) {
		setSavedName(name);
		setDraft(name);
	}

	const commit = () => {
		if (saving || draft === name) return;
		const next = draft.trim();
		if (!next || next === name) {
			setDraft(name);
			return;
		}
		setDraft(next);
		setSaving(true);
		onRename(next)
			.catch(() => setDraft(name))
			.finally(() => setSaving(false));
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
		if (event.nativeEvent.isComposing) return;
		if (event.key === "Enter") {
			event.preventDefault();
			commit();
		} else if (event.key === "Escape" && draft !== name) {
			event.preventDefault();
			event.stopPropagation();
			setDraft(name);
		}
	};

	return (
		<Input
			className="h-10 w-full px-3 disabled:cursor-not-allowed disabled:opacity-50"
			disabled={disabled}
			id={id}
			maxLength={ENVIRONMENT_NAME_MAX_LENGTH}
			onBlur={commit}
			onChange={(event) => setDraft(event.target.value)}
			onKeyDown={handleKeyDown}
			readOnly={saving}
			value={draft}
			variant="ghost"
		/>
	);
}
