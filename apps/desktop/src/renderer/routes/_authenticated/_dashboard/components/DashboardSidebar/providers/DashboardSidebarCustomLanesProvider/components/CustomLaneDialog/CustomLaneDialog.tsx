import { Dialog, DialogContent } from "@superset/ui/dialog";
import { CustomLaneForm } from "./components/CustomLaneForm";

interface CustomLaneDialogProps {
	/** Null when closed; `initialName` is set when renaming. */
	request: { key: string; initialName: string | null } | null;
	onOpenChange: (open: boolean) => void;
	onSubmit: (name: string) => void;
}

export function CustomLaneDialog({
	request,
	onOpenChange,
	onSubmit,
}: CustomLaneDialogProps) {
	return (
		<Dialog open={request !== null} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-sm">
				{request && (
					<CustomLaneForm
						key={request.key}
						initialName={request.initialName}
						onSubmit={onSubmit}
						onCancel={() => onOpenChange(false)}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}
