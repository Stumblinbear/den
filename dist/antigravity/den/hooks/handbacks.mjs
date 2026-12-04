import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const onReturn =
	"Invoke Den’s triage skill afresh for each Den implementer report, including a clean report, even when the skill is already in context.";
export const isImplementer = (role) =>
	typeof role === "string" && /^den-implementer(?:-low|-high)?$/.test(role);

export function digest(value) {
	return createHash("sha256").update(value).digest("hex");
}

// Store only event identities. The report and file contents stay in the host.
export function flag(directory, name) {
	mkdirSync(directory, { recursive: true, mode: 0o700 });
	writeFileSync(join(directory, name), "", { mode: 0o600 });
}

export function consume(directory, accepts) {
	let names;
	try {
		names = readdirSync(directory);
	} catch (error) {
		if (error.code === "ENOENT") return [];
		throw error;
	}

	const consumed = [];
	for (const name of names.filter(accepts)) {
		try {
			unlinkSync(join(directory, name));
			consumed.push(name);
		} catch (error) {
			if (error.code !== "ENOENT") throw error;
		}
	}
	return consumed;
}
