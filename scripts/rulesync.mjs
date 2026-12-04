import { createHash } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import process from "node:process";

const version = "43.19.0";
const platforms = {
	"darwin-arm64":
		"196b36f760d410fc2af5beac00e03f183f8650dc7563e9897100e35a3eb12d0f",
	"darwin-x64":
		"ede3737f469e65d9d9731eb88d2dbfec5b63d38551f48838310b6774839a18d8",
	"linux-arm64":
		"81209e05c3c1e5118425719ec1ab89da046956333834d2c40a1510a6cd7240f6",
	"linux-x64":
		"19cbfbb3cce4a22397afd433d0e4e564b6042eae218e7ba0761bb99f0b92ca30",
	"windows-x64.exe":
		"bcd283e5933cd65f07b27830f3991282d2b2386bf32ec1d0f0befdd60f934ec8",
};

export async function rulesyncBinary(cache) {
	const platform =
		process.platform === "win32"
			? `windows-${process.arch}.exe`
			: `${process.platform}-${process.arch}`;
	const hash = platforms[platform];
	if (!hash) throw new Error(`Unsupported build platform: ${platform}`);
	const name = `rulesync-${platform}`;
	const path = join(cache, `v${version}`, name);
	const checksum = (bytes) => createHash("sha256").update(bytes).digest("hex");
	try {
		if (checksum(await readFile(path)) === hash) return path;
		throw new Error(`Cached Rulesync checksum mismatch: ${path}`);
	} catch (error) {
		if (error.code !== "ENOENT") throw error;
	}
	const url = `https://github.com/dyoshikawa/rulesync/releases/download/v${version}/${name}`;
	const response = await fetch(url);
	if (!response.ok) throw new Error(`Downloading ${url}: ${response.status}`);
	const bytes = Buffer.from(await response.arrayBuffer());
	if (checksum(bytes) !== hash)
		throw new Error(`Rulesync v${version} checksum mismatch`);
	await mkdir(join(cache, `v${version}`), { recursive: true });
	const temp = `${path}.${process.pid}.tmp`;
	await writeFile(temp, bytes);
	await chmod(temp, 0o755);
	await rename(temp, path);
	return path;
}
