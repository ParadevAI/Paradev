import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { useEffect, useState } from "react";
import { useProjectLinkChoice } from "renderer/stores/project-link-choice";

export function ProjectLinkDialog() {
	const { t } = useLingui();
	const [search, setSearch] = useState("");
	const candidates = useProjectLinkChoice((state) => state.candidates);
	const incomplete = useProjectLinkChoice((state) => state.incomplete);
	const resolve = useProjectLinkChoice((state) => state.resolve);
	const registerConsumer = useProjectLinkChoice(
		(state) => state.registerConsumer,
	);
	useEffect(() => registerConsumer(), [registerConsumer]);
	useEffect(() => {
		if (candidates) setSearch("");
	}, [candidates]);
	const visible = candidates?.filter((candidate) =>
		`${candidate.name} ${candidate.repoUrl ?? ""} ${candidate.hostNames.join(" ")}`
			.toLowerCase()
			.includes(search.toLowerCase()),
	);

	return (
		<Dialog
			open={candidates !== null}
			onOpenChange={(open) => {
				if (!open) resolve(null);
			}}
		>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>
						<Trans>Check existing projects</Trans>
					</DialogTitle>
					<DialogDescription>
						{candidates?.length ? (
							<Trans>
								Choose an existing project to link this repository, or create a
								separate project.
							</Trans>
						) : (
							<Trans>
								No matching projects were found on the available devices.
							</Trans>
						)}
					</DialogDescription>
					{incomplete && (
						<p className="text-sm text-muted-foreground">
							<Trans>
								Some devices are unavailable or still loading. Other matching
								projects may not appear.
							</Trans>
						</p>
					)}
				</DialogHeader>
				{(candidates?.length ?? 0) > 4 && (
					<Input
						value={search}
						onChange={(event) => setSearch(event.target.value)}
						placeholder={t({ message: "Search projects…" })}
						aria-label={t({ message: "Search projects" })}
					/>
				)}
				<div className="flex max-h-72 flex-col gap-2 overflow-y-auto">
					{visible?.map((candidate) => (
						<Button
							key={candidate.id}
							variant="outline"
							disabled={candidate.isLocal}
							className="h-auto justify-start text-left"
							onClick={() => resolve(candidate.id)}
						>
							<span className="flex flex-col">
								<span>{candidate.name}</span>
								{candidate.isLocal && (
									<span className="text-xs text-muted-foreground">
										<Trans>Already on this device</Trans>
									</span>
								)}
								<span className="text-xs text-muted-foreground">
									{candidate.hostNames.join(", ")}
								</span>
								<span className="text-xs text-muted-foreground">
									{candidate.repoUrl}
								</span>
							</span>
						</Button>
					))}
				</div>
				<DialogFooter>
					<Button variant="ghost" onClick={() => resolve(null)}>
						<Trans>Cancel</Trans>
					</Button>
					<Button variant="outline" onClick={() => resolve("create")}>
						<Trans>Create separate project</Trans>
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
