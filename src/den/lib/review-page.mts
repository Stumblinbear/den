import { isAbsolute, relative, resolve, sep } from "node:path";
import { CSS, escapeHtml, lineRows } from "./diff-page.mts";
import type { Range } from "./diff-range.mts";

export interface ReviewFinding {
	readonly id: string;
	readonly kind: string;
	readonly title: string;
	readonly path: string;
	readonly line: number;
	readonly side?: "old" | "new";
	readonly scenario: string;
	readonly evidence?: string;
	readonly repair?: string;
	readonly preExisting: boolean;
}

interface Note {
	readonly finding: ReviewFinding;
	readonly anchor: string;
	readonly path: string;
}

function noteHtml({ finding, anchor }: Note): string {
	const side = finding.side ? ` (${finding.side})` : "";
	const where = `${finding.path}:${finding.line}${side}`;
	const evidence = finding.evidence
		? `<p><b>Evidence</b> ${escapeHtml(finding.evidence)}</p>`
		: "";
	const repair = finding.repair
		? `<p><b>Suggested fix</b> ${escapeHtml(finding.repair)}</p>`
		: "";
	return `<article id="${anchor}" class="finding"><h3>${escapeHtml(finding.kind)} · ${escapeHtml(finding.title)}</h3><small>${escapeHtml(finding.id)} · ${escapeHtml(where)}${finding.preExisting ? " · pre-existing" : ""}</small>
<p>${escapeHtml(finding.scenario)}</p>${evidence}${repair}</article>`;
}

function repoPath(root: string, path: string): string {
	return relative(root, isAbsolute(path) ? path : resolve(root, path))
		.split(sep)
		.join("/");
}

/** Places each finding beside its numbered row or in the list of unmatched locations. */
export function renderReviewPage(
	read: Range,
	range: string,
	findings: readonly ReviewFinding[],
): string {
	const notes = findings.map(
		(finding, i): Note => ({
			finding,
			anchor: `finding-${i + 1}`,
			path:
				"failure" in read ? finding.path : repoPath(read.root, finding.path),
		}),
	);
	const links = notes
		.map(
			({ finding, anchor }) =>
				`<li><a href="#${anchor}"><code>${escapeHtml(finding.id)}</code> · ${escapeHtml(finding.kind)} · ${escapeHtml(finding.title)}</a></li>`,
		)
		.join("");
	const unmatched = new Set(notes);
	const sections = [];
	for (const file of "failure" in read ? [] : read.files) {
		if (file.body.kind !== "lines") continue;
		const byLine = new Map<string, Note[]>();
		for (const note of notes) {
			if (note.path !== file.path) continue;
			const side =
				note.finding.side ?? (file.change === "deleted" ? "old" : "new");
			const key = `${side}:${note.finding.line}`;
			const atLine = byLine.get(key) ?? [];
			atLine.push(note);
			byLine.set(key, atLine);
		}
		const rows = lineRows(file.body.hunks, (oldLine, newLine) => {
			const after = [
				...(byLine.get(`old:${oldLine}`) ?? []),
				...(byLine.get(`new:${newLine}`) ?? []),
			];
			if (!after.length) return "";
			for (const note of after) unmatched.delete(note);
			return `<tr><td class="annotation" colspan="3">${after.map(noteHtml).join("")}</td></tr>`;
		});
		sections.push(
			`<details class="file"${byLine.size ? " open" : ""}><summary><span class="path">${escapeHtml(file.path)}</span><span class="counts">+${file.added} −${file.removed}</span></summary><div class="scroll"><table><tbody>${rows}</tbody></table></div></details>`,
		);
	}
	const missing = unmatched.size
		? `<section class="unmatched"><h2>Findings outside the displayed lines</h2>${Array.from(unmatched, noteHtml).join("")}</section>`
		: "";
	const diagnostic =
		"failure" in read ? `<p>${escapeHtml(read.failure)}</p>` : "";
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Review findings</title><style>${CSS}
h2 { margin:12px 0; font-size:17px } h3 { margin:0; font-size:15px }
nav ol { margin:0; padding-left:24px } nav li + li { margin-top:4px } nav a { display:inline; color:var(--accent) }
.annotation { white-space:normal; padding:8px 12px } .finding { scroll-margin-top:48px; max-width:76ch; padding:9px 12px; background:var(--bg); border-left:3px solid var(--accent); font:15px/1.45 system-ui,sans-serif; overflow-wrap:anywhere }
.finding small {color:var(--mute)} .finding p { margin:6px 0 0; white-space:pre-wrap } .finding + .finding { margin-top:8px } .unmatched {padding:0 16px}
</style></head><body><header><h1>Review findings</h1><p>${notes.length} finding${notes.length === 1 ? "" : "s"} · <code>${escapeHtml(range)}</code></p>${diagnostic}</header>
${links ? `<nav aria-label="Findings"><ol>${links}</ol></nav>` : ""}<main>${missing}${sections.join("\n")}</main></body></html>`;
}
