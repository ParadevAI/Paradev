import { WaveSpinner } from "@superset/ui/atoms/WaveSpinner";
import { StateGlyph } from "@/app/[lang]/components/StateGlyph";

export function WorkingSpinner() {
	return (
		<span className="relative">
			<span className="block opacity-30">
				<StateGlyph state="working" />
			</span>
			<WaveSpinner className="absolute inset-0 m-auto text-amber-500" />
		</span>
	);
}
