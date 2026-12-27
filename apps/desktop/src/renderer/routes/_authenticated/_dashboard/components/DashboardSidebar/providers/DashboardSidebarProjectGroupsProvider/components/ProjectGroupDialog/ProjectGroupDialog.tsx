import { Dialog, DialogContent } from "@superset/ui/dialog";
import { ProjectGroupForm } from "./components/ProjectGroupForm";

interface ProjectGroupDialogProps {
	/** Null when closed; `initialName` is set when renaming. */
	request: { key: string; initialName: string | null } | null;
	onOpenChange: (open: boolean) => void;
	onSubmit: (name: string) => void;
}

export function ProjectGroupDialog({
	request,
	onOpenChange,
	onSubmit,
}: ProjectGroupDialogProps) {
	return (
		<Dialog open={request !== null} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-sm">
				{request && (
					<ProjectGroupForm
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
