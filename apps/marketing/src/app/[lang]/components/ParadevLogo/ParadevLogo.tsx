import { BRAND } from "@superset/shared/brand";
import { ParadevMark } from "../ParadevMark";

export function ParadevLogo() {
	return (
		<span className="inline-flex items-center gap-2 text-lg font-medium leading-none tracking-[-0.03em] text-foreground">
			<ParadevMark className="h-[1.1875rem] w-auto" />
			{BRAND.NAME}
		</span>
	);
}
