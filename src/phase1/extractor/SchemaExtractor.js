/**
 * SchemaExtractor - Phase 1: Schema Analysis & Boundary Detection
 *
 * Responsibility:
 *   - Walk JSON Schema trees from parsed endpoints
 *   - Identify field types, constraints (min/max, enum, format, pattern, required)
 *   - Produce a structured FieldSpec map for each endpoint's request body / query params
 *   - This feeds into both AI prompts and rule-based boundary value generation
 */

/**
 * @typedef {Object} FieldSpec
 * @property {string} name - Dot-notation path (e.g. "user.address.zip")
 * @property {string} type - JSON Schema type
 * @property {boolean} required
 * @property {*} [minimum]
 * @property {*} [maximum]
 * @property {number} [minLength]
 * @property {number} [maxLength]
 * @property {string} [pattern]
 * @property {string} [format] - e.g. 'email', 'date-time', 'uuid'
 * @property {Array} [enum]
 * @property {boolean} [nullable]
 * @property {FieldSpec[]} [properties] - Nested fields for objects
 * @property {FieldSpec} [items] - Element type for arrays
 */

export class SchemaExtractor {
  /**
   * Extract a flat list of FieldSpecs from a JSON Schema object.
   * Handles nested objects and arrays recursively.
   *
   * @param {Object} schema - Dereferenced JSON Schema
   * @param {string} [prefix=''] - Field name prefix for nested paths
   * @param {string[]} [requiredFields=[]] - Fields marked required at this level
   * @returns {FieldSpec[]}
   */
  static extractFields(schema, prefix = '', requiredFields = []) {
    if (!schema) return [];

    const fields = [];

    // Handle allOf / anyOf / oneOf by merging the first valid schema
    const resolved = SchemaExtractor._resolveComposedSchema(schema);
    if (!resolved) return [];

    if (resolved.type === 'object' || resolved.properties) {
      const props = resolved.properties || {};
      const required = resolved.required || requiredFields;

      for (const [propName, propSchema] of Object.entries(props)) {
        const fieldPath = prefix ? `${prefix}.${propName}` : propName;
        const isRequired = required.includes(propName);

        const fieldSpec = {
          name: fieldPath,
          type: propSchema.type || SchemaExtractor._inferType(propSchema),
          required: isRequired,
          nullable: propSchema.nullable || false,
          description: propSchema.description || '',
        };

        // Numeric constraints
        if (propSchema.minimum !== undefined) fieldSpec.minimum = propSchema.minimum;
        if (propSchema.maximum !== undefined) fieldSpec.maximum = propSchema.maximum;
        if (propSchema.exclusiveMinimum !== undefined) fieldSpec.exclusiveMinimum = propSchema.exclusiveMinimum;
        if (propSchema.exclusiveMaximum !== undefined) fieldSpec.exclusiveMaximum = propSchema.exclusiveMaximum;
        if (propSchema.multipleOf !== undefined) fieldSpec.multipleOf = propSchema.multipleOf;

        // String constraints
        if (propSchema.minLength !== undefined) fieldSpec.minLength = propSchema.minLength;
        if (propSchema.maxLength !== undefined) fieldSpec.maxLength = propSchema.maxLength;
        if (propSchema.pattern !== undefined) fieldSpec.pattern = propSchema.pattern;
        if (propSchema.format !== undefined) fieldSpec.format = propSchema.format;

        // Array constraints
        if (propSchema.minItems !== undefined) fieldSpec.minItems = propSchema.minItems;
        if (propSchema.maxItems !== undefined) fieldSpec.maxItems = propSchema.maxItems;

        // Enum values
        if (propSchema.enum) fieldSpec.enum = propSchema.enum;

        // Default value
        if (propSchema.default !== undefined) fieldSpec.default = propSchema.default;

        // Recursively extract nested object fields
        if ((propSchema.type === 'object' || propSchema.properties) && propSchema.properties) {
          fieldSpec.properties = SchemaExtractor.extractFields(propSchema, fieldPath, propSchema.required || []);
        }

        // Array item schema
        if (propSchema.type === 'array' && propSchema.items) {
          fieldSpec.items = {
            type: propSchema.items.type || 'object',
            schema: propSchema.items,
          };
        }

        fields.push(fieldSpec);
      }
    }

    return fields;
  }

  /**
   * Generate boundary values for a single FieldSpec.
   * This is rule-based (no AI) and covers common edge cases.
   *
   * @param {FieldSpec} field
   * @returns {{ valid: Array, invalid: Array }}
   */
  static generateBoundaryValues(field) {
    const valid = [];
    const invalid = [];

    switch (field.type) {
      case 'integer':
      case 'number': {
        const min = field.minimum ?? (field.exclusiveMinimum !== undefined ? field.exclusiveMinimum + 1 : null);
        const max = field.maximum ?? (field.exclusiveMaximum !== undefined ? field.exclusiveMaximum - 1 : null);

        if (min !== null) {
          valid.push(min);        // exact min
          valid.push(min + 1);    // min + 1
          invalid.push(min - 1);  // below min
        }
        if (max !== null) {
          valid.push(max);        // exact max
          valid.push(max - 1);    // max - 1
          invalid.push(max + 1);  // above max
        }

        // Always include zero and negative
        if (min === null || min <= 0) valid.push(0);
        invalid.push(-1);
        invalid.push(Number.MAX_SAFE_INTEGER);

        // Type mismatches
        invalid.push('not-a-number');
        invalid.push(null);
        break;
      }

      case 'string': {
        if (field.enum) {
          valid.push(...field.enum.slice(0, 2));
          invalid.push('INVALID_ENUM_VALUE_XYZ');
          invalid.push('');
          break;
        }

        const minLen = field.minLength ?? 0;
        const maxLen = field.maxLength;

        valid.push('a'.repeat(Math.max(minLen, 1)));  // min length string
        if (maxLen) valid.push('a'.repeat(maxLen));   // max length string

        // Below min
        if (minLen > 0) {
          invalid.push('');                              // empty string
          invalid.push('a'.repeat(minLen - 1));          // too short
        }

        // Above max
        if (maxLen) {
          invalid.push('a'.repeat(maxLen + 1));          // too long
        }

        // Format-specific
        if (field.format === 'email') {
          valid.push('test@example.com');
          invalid.push('not-an-email');
          invalid.push('@missing-user.com');
        }
        if (field.format === 'date-time') {
          valid.push('2024-01-15T10:30:00Z');
          invalid.push('not-a-date');
          invalid.push('2024-13-45T99:99:99Z');
        }
        if (field.format === 'uuid') {
          valid.push('550e8400-e29b-41d4-a716-446655440000');
          invalid.push('not-a-uuid');
        }
        if (field.format === 'date') {
          valid.push('2024-01-15');
          invalid.push('15-01-2024');
        }

        // Pattern-specific
        if (field.pattern) {
          invalid.push('!!!INVALID_PATTERN!!!');
        }

        // Type mismatches
        invalid.push(12345);
        invalid.push(true);
        break;
      }

      case 'boolean': {
        valid.push(true, false);
        invalid.push('true');    // string instead of boolean
        invalid.push(1);         // int instead of boolean
        invalid.push(null);
        break;
      }

      case 'array': {
        const minItems = field.minItems ?? 0;
        const maxItems = field.maxItems;

        valid.push([]);           // empty array (valid if minItems=0)
        valid.push(['item1']);    // single item

        if (minItems > 0) {
          invalid.push([]);       // empty when min > 0
        }
        if (maxItems) {
          const oversized = Array(maxItems + 1).fill('item');
          invalid.push(oversized);
        }

        invalid.push('not-an-array');
        invalid.push(null);
        break;
      }

      case 'object': {
        valid.push({});
        invalid.push('not-an-object');
        invalid.push([]);
        invalid.push(null);
        break;
      }
    }

    // Universal invalid cases for any nullable=false field
    if (!field.nullable) {
      invalid.push(null);
      invalid.push(undefined);
    }

    return {
      valid: [...new Set(valid.filter(v => v !== null && v !== undefined))],
      invalid: [...new Set(invalid)],
    };
  }

  /**
   * Resolve composed schemas (allOf, anyOf, oneOf) by merging/picking first.
   * @param {Object} schema
   * @returns {Object|null}
   */
  static _resolveComposedSchema(schema) {
    if (schema.allOf) {
      // Merge all schemas
      return schema.allOf.reduce((merged, s) => ({
        ...merged,
        ...s,
        properties: { ...(merged.properties || {}), ...(s.properties || {}) },
        required: [...(merged.required || []), ...(s.required || [])],
      }), {});
    }
    if (schema.anyOf || schema.oneOf) {
      // Use first schema as representative
      return (schema.anyOf || schema.oneOf)[0];
    }
    return schema;
  }

  /**
   * Infer type from schema when 'type' field is missing.
   * @param {Object} schema
   * @returns {string}
   */
  static _inferType(schema) {
    if (schema.properties || schema.additionalProperties) return 'object';
    if (schema.items) return 'array';
    if (schema.enum) return typeof schema.enum[0];
    return 'string';
  }
}
