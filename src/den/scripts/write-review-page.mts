import {
	existsSync,
	mkdtempSync,
	readFileSync,
	renameSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import process from "node:process";
import { readRange } from "../lib/diff-range.mts";
import { type ReviewFinding, renderReviewPage } from "../lib/review-page.mts";

function isFinding(value: unknown): value is ReviewFinding {
	if (!value || typeof value !== "object") return false;
	const f = value as Record<string, unknown>;
	return (
		["id", "kind", "title", "path", "scenario"].every(
			(key) => typeof f[key] === "string",
		) &&
		Number.isInteger(f["line"]) &&
		typeof f["preExisting"] === "boolean" &&
		[undefined, "old", "new"].includes(f["side"] as string | undefined) &&
		[f["evidence"], f["repair"]].every(
			(field) => field === undefined || typeof field === "string",
		)
	);
}

function findingsFrom(source: string): ReviewFinding[] {
	const data = JSON.parse(readFileSync(source === "-" ? 0 : source, "utf8"));
	const findings: unknown = Array.isArray(data) ? data : data?.findings;
	if (!Array.isArray(findings) || !findings.every(isFinding))
		throw new Error("Expected a review report containing structured findings.");
	return findings;
}

function main(): string {
	const [repo, range, source, run] = process.argv.slice(2);
	if (!repo || range === undefined || !source)
		throw new Error(
			"Usage: write-review-page.mts <repository> <range> <report.json | -> [run-directory]",
		);
	const findings = findingsFrom(source);
	const directory = run
		? resolve(run)
		: mkdtempSync(join(tmpdir(), "den-review-"));
	const published = join(directory, "review");
	const page = join(published, "findings.html");
	if (existsSync(page)) return page;

	process.chdir(repo);
	const read = readRange(range, "numbered");
	const temp = mkdtempSync(join(directory, "publishing-"));
	try {
		writeFileSync(
			join(temp, "findings.html"),
			renderReviewPage(read, range || "HEAD", findings),
			{ mode: 0o600 },
		);
		try {
			// A directory rename cannot replace an existing nonempty directory.
			// Whichever submission finishes first preserves the pre-fix diff.
			renameSync(temp, published);
		} catch (error) {
			if (!existsSync(page)) throw error;
		}
	} finally {
		rmSync(temp, { recursive: true, force: true });
	}
	return page;
}
try {
	process.stdout.write(`${main()}\n`);
} catch (error) {
	process.stderr.write(
		`${error instanceof Error ? error.message : String(error)}\n`,
	);
	process.exitCode = 1;
}
