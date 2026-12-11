import { z } from "zod";
import { AiProviderError } from "@/lib/ai/provider";

type JsonSchema = Record<string, unknown>;
const allowed = new Set(["type", "properties", "required", "additionalProperties", "items", "enum", "description", "anyOf"]);
const scalarTypes = new Set(["string", "number", "integer", "boolean", "null"]);

function unsupported(): never {
  throw new AiProviderError("INVALID_OUTPUT", "AI output schema is not supported by strict mode");
}

function isObject(value: unknown): value is JsonSchema {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validate(node: unknown, root = false): void {
  if (!isObject(node)) unsupported();
  if (Object.keys(node).some(key => !allowed.has(key))) unsupported();
  if (node.description !== undefined && typeof node.description !== "string") unsupported();

  if (node.anyOf !== undefined) {
    if (root || !Array.isArray(node.anyOf) || node.anyOf.length < 2 || Object.keys(node).some(key => key !== "anyOf" && key !== "description")) unsupported();
    node.anyOf.forEach(item => validate(item));
    return;
  }

  const types = Array.isArray(node.type) ? node.type : [node.type];
  if (types.length < 1 || types.length > 2 || types.some(type => !scalarTypes.has(type) && type !== "object" && type !== "array")) unsupported();
  if (types.length === 2 && (root || !types.includes("null") || types.filter(type => type !== "null").length !== 1)) unsupported();
  const type = types.find(value => value !== "null");
  if (root && type !== "object") unsupported();

  if (node.enum !== undefined) {
    if (!Array.isArray(node.enum) || node.enum.length === 0 || !node.enum.every(value => typeof value === type)) unsupported();
  }
  if (type === "object") {
    if (!isObject(node.properties) || node.additionalProperties !== false) unsupported();
    const keys = Object.keys(node.properties);
    const required = node.required;
    if (!Array.isArray(required) || required.length !== keys.length || new Set(required).size !== keys.length || keys.some(key => !required.includes(key))) unsupported();
    if (node.items !== undefined || node.enum !== undefined) unsupported();
    Object.values(node.properties).forEach(item => validate(item));
  } else if (type === "array") {
    if (node.items === undefined || node.properties !== undefined || node.required !== undefined || node.additionalProperties !== undefined || node.enum !== undefined) unsupported();
    validate(node.items);
  } else if (node.properties !== undefined || node.required !== undefined || node.additionalProperties !== undefined || node.items !== undefined) {
    unsupported();
  }
}

export function strictGroqSchema(schema: z.ZodType<unknown>): JsonSchema {
  let converted: JsonSchema;
  try {
    converted = z.toJSONSchema(schema, {
      target: "draft-07", unrepresentable: "throw", cycles: "throw", reused: "inline", metadata: z.registry(),
      override: ({ zodSchema }) => {
        const checks = zodSchema._zod.def.checks;
        if (checks?.some(check => check._zod.def.check === "custom")) unsupported();
      },
    }) as JsonSchema;
  } catch {
    return unsupported();
  }
  const { $schema: _version, ...body } = converted;
  void _version;
  validate(body, true);
  return body;
}
