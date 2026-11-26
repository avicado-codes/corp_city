// Company tool shapes (zod) → JSON Schema for function calling. Our shapes are simple (strings,
// numbers, enums, arrays, flat objects), so a small converter beats a dependency.
import type { z } from "zod";

type Json = Record<string, unknown>;

function conv(t: z.ZodTypeAny): Json {
  const d = (t as any)._def;
  const desc = t.description ? { description: t.description } : {};
  switch (d.typeName) {
    case "ZodOptional":
    case "ZodNullable":
    case "ZodDefault":
      return conv(d.innerType);
    case "ZodString":
      return { type: "string", ...desc };
    case "ZodNumber":
      return { type: d.checks?.some((c: any) => c.kind === "int") ? "integer" : "number", ...desc };
    case "ZodBoolean":
      return { type: "boolean", ...desc };
    case "ZodEnum":
      return { type: "string", enum: [...d.values], ...desc };
    case "ZodArray":
      return { type: "array", items: conv(d.type), ...desc };
    case "ZodObject":
      return objectSchema(d.shape());
    default:
      return { type: "string", ...desc };
  }
}

const optional = (t: z.ZodTypeAny) => ["ZodOptional", "ZodDefault"].includes((t as any)._def.typeName);

export function objectSchema(shape: z.ZodRawShape): Json {
  const properties: Json = {};
  const required: string[] = [];
  for (const [k, v] of Object.entries(shape)) {
    properties[k] = conv(v as z.ZodTypeAny);
    if (!optional(v as z.ZodTypeAny)) required.push(k);
  }
  return required.length ? { type: "object", properties, required } : { type: "object", properties };
}

/** Gemini's OpenAPI subset: upper-case type names; an object with no properties is left out. */
export function geminiSchema(s: Json): Json | undefined {
  if (s.type === "object" && !Object.keys((s.properties as Json) ?? {}).length) return undefined;
  const walk = (x: Json): Json => {
    const out: Json = { ...x, type: String(x.type).toUpperCase() };
    if (x.items) out.items = walk(x.items as Json);
    if (x.properties) out.properties = Object.fromEntries(Object.entries(x.properties as Json).map(([k, v]) => [k, walk(v as Json)]));
    return out;
  };
  return walk(s);
}
