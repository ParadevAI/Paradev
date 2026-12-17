export interface GitHubInstallationOption {
	id: string;
	installationId: string;
	accountLogin: string;
	accountType: string;
}

export interface PickedRepository {
	id: string;
	name: string;
	fullName: string;
}
