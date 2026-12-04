// The host supplies a JSON schema with every structured agent call. The portable
// bridge checks the subset used by the two shipped workflows before accepting
// a response. An unsupported keyword must fail rather than weaken validation.
const supported = new Set([
	"type",
	"description",
	"properties",
	"items",
	"required",
	"enum",
	"maxLength",
]);

export function validateReply(value, schema, path = "report") {
	for (const key of Object.keys(schema)) {
		if (!supported.has(key))
			throw new Error(`Unsupported workflow schema keyword: ${key}`);
	}
	if (schema.enum && !schema.enum.includes(value)) {
		throw new Error(`${path} must be one of ${schema.enum.join(", ")}`);
	}
	switch (schema.type) {
		case "object":
			if (value === null || typeof value !== "object" || Array.isArray(value))
				break;
			for (const key of schema.required ?? []) {
				if (!Object.hasOwn(value, key))
					throw new Error(`${path} is missing ${key}`);
			}
			for (const [key, property] of Object.entries(schema.properties ?? {})) {
				if (Object.hasOwn(value, key))
					validateReply(value[key], property, `${path}.${key}`);
			}
			return;
		case "array":
			if (!Array.isArray(value)) break;
			for (const [i, item] of value.entries())
				validateReply(item, schema.items, `${path}[${i}]`);
			return;
		case "string":
			if (typeof value !== "string") break;
			if (
				schema.maxLength !== undefined &&
				[...value].length > schema.maxLength
			) {
				throw new Error(`${path} exceeds ${schema.maxLength} characters`);
			}
			return;
		case "integer":
			if (Number.isInteger(value)) return;
			break;
		case "boolean":
			if (typeof value === "boolean") return;
			break;
		default:
			throw new Error(`Unsupported workflow schema type: ${schema.type}`);
	}
	throw new Error(`${path} must have type ${schema.type}`);
}
