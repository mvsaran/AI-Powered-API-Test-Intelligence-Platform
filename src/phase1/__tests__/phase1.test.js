/**
 * Phase 1 Unit Tests - Parser and Extractor (no AI needed)
 *
 * Tests the deterministic components:
 *   - SwaggerParser: loading, parsing, extracting endpoints
 *   - SchemaExtractor: field extraction, boundary value generation
 *
 * Run with: node --experimental-vm-modules src/phase1/__tests__/phase1.test.js
 */

import assert from 'assert';
import path from 'path';
import { fileURLToPath } from 'url';
import { SwaggerParser } from '../parser/SwaggerParser.js';
import { SchemaExtractor } from '../extractor/SchemaExtractor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE_SPEC = path.resolve(__dirname, '../../../samples/petstore.yaml');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    console.log(`  ✅ ${name}`);
    passed++;
  } catch (err) {
    console.error(`  ❌ ${name}`);
    console.error(`     ${err.message}`);
    failed++;
  }
}

// ─── SwaggerParser Tests ─────────────────────────────────────────────────────

console.log('\n🧪 SwaggerParser Tests\n');

const parser = new SwaggerParser(SAMPLE_SPEC);
await parser.load();

await test('Loads and dereferences spec without error', () => {
  assert.ok(parser.api, 'API object should exist');
});

await test('Detects OpenAPI 3 spec version', () => {
  assert.strictEqual(parser.getSpecVersion(), 'openapi3');
});

await test('Extracts correct base URL', () => {
  const url = parser.getBaseUrl();
  assert.strictEqual(url, 'https://api.petstore.example.com/v1');
});

await test('Extracts correct API metadata', () => {
  const meta = parser.getMetadata();
  assert.strictEqual(meta.title, 'Petstore API');
  assert.strictEqual(meta.version, '1.0.0');
  assert.ok(meta.baseUrl.startsWith('https://'));
});

await test('Extracts all endpoints (5 expected for petstore)', () => {
  const endpoints = parser.extractEndpoints();
  assert.strictEqual(endpoints.length, 6, `Expected 6 endpoints, got ${endpoints.length}`);
});

await test('Endpoint has correct shape', () => {
  const endpoints = parser.extractEndpoints();
  const createPet = endpoints.find(e => e.operationId === 'createPet');
  assert.ok(createPet, 'createPet operation should exist');
  assert.strictEqual(createPet.method, 'POST');
  assert.strictEqual(createPet.path, '/pets');
  assert.ok(Array.isArray(createPet.parameters));
  assert.ok(createPet.requestBody !== null);
  assert.ok(typeof createPet.responses === 'object');
});

await test('Path parameters are correctly flagged as required', () => {
  const endpoints = parser.extractEndpoints();
  const getPet = endpoints.find(e => e.operationId === 'getPetById');
  const petIdParam = getPet.parameters.find(p => p.name === 'petId');
  assert.ok(petIdParam, 'petId parameter should exist');
  assert.strictEqual(petIdParam.required, true);
  assert.strictEqual(petIdParam.in, 'path');
});

await test('Query parameters with schema constraints are extracted', () => {
  const endpoints = parser.extractEndpoints();
  const listPets = endpoints.find(e => e.operationId === 'listPets');
  const limitParam = listPets.parameters.find(p => p.name === 'limit');
  assert.ok(limitParam);
  assert.strictEqual(limitParam.schema.minimum, 1);
  assert.strictEqual(limitParam.schema.maximum, 100);
});

await test('Security schemes are extracted', () => {
  const schemes = parser.getSecuritySchemes();
  assert.ok(schemes.bearerAuth, 'bearerAuth scheme should exist');
  assert.strictEqual(schemes.bearerAuth.type, 'http');
  assert.strictEqual(schemes.bearerAuth.scheme, 'bearer');
});

await test('Security requirements are applied to secured endpoints', () => {
  const endpoints = parser.extractEndpoints();
  const createPet = endpoints.find(e => e.operationId === 'createPet');
  assert.ok(createPet.security.includes('bearerAuth'));
});

await test('Unsecured endpoints have no security requirements', () => {
  const endpoints = parser.extractEndpoints();
  const listPets = endpoints.find(e => e.operationId === 'listPets');
  assert.strictEqual(listPets.security.length, 0);
});

await test('Throws on non-existent spec file', async () => {
  const badParser = new SwaggerParser('/nonexistent/spec.yaml');
  try {
    await badParser.load();
    assert.fail('Should have thrown');
  } catch (err) {
    assert.ok(err.message.includes('not found') || err.message.includes('ENOENT'));
  }
});

// ─── SchemaExtractor Tests ───────────────────────────────────────────────────

console.log('\n🧪 SchemaExtractor Tests\n');

await test('Extracts top-level required string field', () => {
  const schema = {
    type: 'object',
    required: ['name'],
    properties: {
      name: { type: 'string', minLength: 1, maxLength: 100 },
    },
  };
  const fields = SchemaExtractor.extractFields(schema);
  assert.strictEqual(fields.length, 1);
  assert.strictEqual(fields[0].name, 'name');
  assert.strictEqual(fields[0].type, 'string');
  assert.strictEqual(fields[0].required, true);
  assert.strictEqual(fields[0].minLength, 1);
  assert.strictEqual(fields[0].maxLength, 100);
});

await test('Marks non-required fields correctly', () => {
  const schema = {
    type: 'object',
    required: ['name'],
    properties: {
      name: { type: 'string' },
      species: { type: 'string' },
    },
  };
  const fields = SchemaExtractor.extractFields(schema);
  const species = fields.find(f => f.name === 'species');
  assert.strictEqual(species.required, false);
});

await test('Extracts enum values', () => {
  const schema = {
    type: 'object',
    properties: {
      status: { type: 'string', enum: ['available', 'pending', 'sold'] },
    },
  };
  const fields = SchemaExtractor.extractFields(schema);
  assert.deepStrictEqual(fields[0].enum, ['available', 'pending', 'sold']);
});

await test('Extracts integer with min/max', () => {
  const schema = {
    type: 'object',
    properties: {
      age: { type: 'integer', minimum: 0, maximum: 50 },
    },
  };
  const fields = SchemaExtractor.extractFields(schema);
  assert.strictEqual(fields[0].minimum, 0);
  assert.strictEqual(fields[0].maximum, 50);
});

await test('Extracts format annotation', () => {
  const schema = {
    type: 'object',
    properties: {
      email: { type: 'string', format: 'email' },
    },
  };
  const fields = SchemaExtractor.extractFields(schema);
  assert.strictEqual(fields[0].format, 'email');
});

await test('Generates boundary values for integer field', () => {
  const field = { name: 'age', type: 'integer', minimum: 0, maximum: 50, nullable: false };
  const { valid, invalid } = SchemaExtractor.generateBoundaryValues(field);

  assert.ok(valid.includes(0), 'min boundary should be valid');
  assert.ok(valid.includes(1), 'min+1 should be valid');
  assert.ok(valid.includes(50), 'max boundary should be valid');
  assert.ok(invalid.includes(-1), 'below min should be invalid');
  assert.ok(invalid.includes(51), 'above max should be invalid');
});

await test('Generates boundary values for string with minLength/maxLength', () => {
  const field = { name: 'name', type: 'string', minLength: 1, maxLength: 100, nullable: false };
  const { valid, invalid } = SchemaExtractor.generateBoundaryValues(field);

  assert.ok(valid.some(v => typeof v === 'string' && v.length >= 1));
  assert.ok(invalid.some(v => v === ''), 'empty string should be invalid when minLength > 0');
  assert.ok(invalid.some(v => typeof v === 'string' && v.length === 101), '101-char string should be invalid');
});

await test('Generates invalid type values for boolean', () => {
  const field = { name: 'active', type: 'boolean', nullable: false };
  const { valid, invalid } = SchemaExtractor.generateBoundaryValues(field);
  assert.ok(valid.includes(true));
  assert.ok(valid.includes(false));
  assert.ok(invalid.includes('true'), 'string "true" should be invalid for boolean');
  assert.ok(invalid.includes(1), 'integer 1 should be invalid for boolean');
});

await test('Resolves allOf composed schemas', () => {
  const schema = {
    allOf: [
      { type: 'object', properties: { id: { type: 'integer' } }, required: ['id'] },
      { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    ],
  };
  const fields = SchemaExtractor.extractFields(schema);
  assert.ok(fields.find(f => f.name === 'id'), 'id from first allOf should be extracted');
  assert.ok(fields.find(f => f.name === 'name'), 'name from second allOf should be extracted');
});

await test('Handles empty schema without throwing', () => {
  const fields = SchemaExtractor.extractFields(null);
  assert.deepStrictEqual(fields, []);
});

await test('Handles schema with no properties', () => {
  const fields = SchemaExtractor.extractFields({ type: 'object' });
  assert.deepStrictEqual(fields, []);
});

// ─── Summary ────────────────────────────────────────────────────────────────

console.log(`\n📊 Results: ${passed} passed, ${failed} failed\n`);

if (failed > 0) {
  process.exit(1);
} else {
  console.log('🎉 All Phase 1 unit tests passed!\n');
}
