import { useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { LuLoaderCircle } from "react-icons/lu";

export function ConversationLoading() {
	const { t } = useLingui();
	return (
		<output
			aria-label={t({ message: "Loading the conversation" })}
			className="flex justify-center py-6 text-muted-foreground"
		>
			<SpinningIcon icon={LuLoaderCircle} className="size-4 animate-spin" />
		</output>
	);
}
