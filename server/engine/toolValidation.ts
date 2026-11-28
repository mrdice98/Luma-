type JsonSchema = Record<string, unknown>;

const MAX_SCHEMA_DEPTH = 16;
const MAX_STRING_LENGTH = 100_000;
const MAX_ARRAY_LENGTH = 1_000;
const DANGEROUS_KEYS = new Set(['__proto__', 'prototype', 'constructor']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkType(value: unknown, type: unknown): boolean {
  const allowed = Array.isArray(type) ? type : [type];
  return allowed.some((item) => {
    switch (item) {
      case 'object': return isRecord(value);
      case 'array': return Array.isArray(value);
      case 'string': return typeof value === 'string';
      case 'integer': return typeof value === 'number' && Number.isSafeInteger(value);
      case 'number': return typeof value === 'number' && Number.isFinite(value);
      case 'boolean': return typeof value === 'boolean';
      case 'null': return value === null;
      default: return true;
    }
  });
}

function validate(value: unknown, schema: JsonSchema, path: string, depth: number): string | null {
  if (depth > MAX_SCHEMA_DEPTH) return `${path} exceeds the supported schema depth.`;

  if (schema.type !== undefined && !checkType(value, schema.type)) {
    const expected = Array.isArray(schema.type) ? schema.type.join(' or ') : String(schema.type);
    return `${path} must be ${expected}.`;
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((candidate) => Object.is(candidate, value))) {
    return `${path} must match one of the allowed values.`;
  }

  if (typeof value === 'string') {
    if (value.length > MAX_STRING_LENGTH) return `${path} exceeds the maximum string length.`;
    if (typeof schema.minLength === 'number' && value.length < schema.minLength) return `${path} is too short.`;
    if (typeof schema.maxLength === 'number' && value.length > schema.maxLength) return `${path} is too long.`;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return `${path} must be a finite number.`;
    if (typeof schema.minimum === 'number' && value < schema.minimum) return `${path} is below its minimum.`;
    if (typeof schema.maximum === 'number' && value > schema.maximum) return `${path} exceeds its maximum.`;
  }

  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_LENGTH) return `${path} exceeds the maximum array length.`;
    if (typeof schema.minItems === 'number' && value.length < schema.minItems) return `${path} has too few items.`;
    if (typeof schema.maxItems === 'number' && value.length > schema.maxItems) return `${path} has too many items.`;
    if (isRecord(schema.items)) {
      for (let index = 0; index < value.length; index += 1) {
        const error = validate(value[index], schema.items, `${path}[${index}]`, depth + 1);
        if (error) return error;
      }
    }
  }

  if (!isRecord(value)) return null;

  const properties = isRecord(schema.properties) ? schema.properties : {};
  const required = Array.isArray(schema.required) ? schema.required : [];
  for (const key of required) {
    if (typeof key === 'string' && !Object.prototype.hasOwnProperty.call(value, key)) {
      return `${path}.${key} is required.`;
    }
  }
  if (typeof schema.maxProperties === 'number' && Object.keys(value).length > schema.maxProperties) {
    return `${path} has too many properties.`;
  }
  for (const [key, childValue] of Object.entries(value)) {
    if (DANGEROUS_KEYS.has(key)) return `${path}.${key} is not allowed.`;
    const childSchema = properties[key];
    if (childSchema === undefined) {
      if (schema.additionalProperties === false) return `${path}.${key} is not allowed.`;
      if (isRecord(schema.additionalProperties)) {
        const error = validate(childValue, schema.additionalProperties, `${path}.${key}`, depth + 1);
        if (error) return error;
      }
      continue;
    }
    if (isRecord(childSchema)) {
      const error = validate(childValue, childSchema, `${path}.${key}`, depth + 1);
      if (error) return error;
    }
  }
  return null;
}

export function validateToolArguments(value: unknown, schema: JsonSchema): string | null {
  return validate(value, schema, 'arguments', 0);
}
