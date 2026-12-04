import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/** A portable host passes the output switch before the skill's argument string. */
export function pageArguments(argv: string[]) {
	const workspacePage = argv[0] === "--workspace-page";
	const argument = (workspacePage ? argv.slice(1) : argv).join(" ");
	return { workspacePage, argument };
}

/** Reserve a durable, Git-ignored page in a workspace, or use Claude's timestamped temp path. */
export function pageFile(
	dirName: string,
	name: string,
	workspace?: string,
): string {
	if (workspace !== undefined) {
		const pages = join(workspace, ".local", "den-pages");
		mkdirSync(pages, { recursive: true });
		const dir = mkdtempSync(join(pages, "page-"));
		writeFileSync(join(dir, ".gitignore"), "*\n");
		return join(dir, `${name}.html`);
	}

	const stamp = new Date()
		.toISOString()
		.replace(/[:.]/g, "-")
		.replace("T", "-")
		.slice(0, 19);
	const dir = join(tmpdir(), dirName);

	mkdirSync(dir, { recursive: true });

	return join(dir, `${name}-${stamp}.html`);
}
