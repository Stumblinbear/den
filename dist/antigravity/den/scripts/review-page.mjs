import { execFileSync } from "node:child_process";
import process from "node:process";
import { fileURLToPath } from "node:url";

/** Snapshot the diff and its annotations before the workflow dispatches fixes. */
export function writeReviewPage(runDir, args, findings) {
	const script = fileURLToPath(
		new URL("./write-review-page.mts", import.meta.url),
	);
	return execFileSync(
		process.execPath,
		[
			"--experimental-strip-types",
			script,
			args.repo,
			args.since ?? args.range ?? "HEAD",
			"-",
			runDir,
		],
		{
			input: JSON.stringify(findings),
			encoding: "utf8",
		},
	).trim();
}
