/**
 * AITestGenerator - Phase 1: AI-Powered Test Case Generation
 *
 * Responsibility:
 *   - Accepts structured endpoint specs from SwaggerParser + field analysis from SchemaExtractor
 *   - Calls OpenAI GPT-4o with a highly structured prompt
 *   - Parses and validates the AI response into typed TestCase objects
 *   - Returns fully formed test case collections ready for Phase 2 execution
 *
 * AI is used ONLY for:
 *   - Generating realistic, semantically valid test data
 *   - Creating business-logic-aware negative cases (e.g. "expired token", "duplicate email")
 *   - Adding human-readable descriptions and assertions
 *
 * AI is NOT used for:
 *   - Schema validation (handled by AJV in Phase 3)
 *   - Test execution (handled by Playwright in Phase 2)
 */

import OpenAI from 'openai';

/**
 * @typedef {Object} TestAssertion
 * @property {'status_code'|'response_time'|'body_field'|'header'|'schema'|'not_empty'|'contains'} type
 * @property {string} [field] - JSONPath or header name
 * @property {*} [expected] - Expected value
 * @property {string} [operator] - 'eq'|'ne'|'gt'|'lt'|'gte'|'lte'|'contains'|'matches'|'exists'
 * @property {string} description - Human-readable assertion description
 */

/**
 * @typedef {Object} TestCase
 * @property {string} id - UUID-like unique identifier
 * @property {string} operationId - From the endpoint spec
 * @property {string} name - Human-readable test name
 * @property {string} description - What this test validates
 * @property {'positive'|'negative_missing_field'|'negative_invalid_type'|'negative_boundary'|'negative_auth'|'negative_business_logic'} category
 * @property {string} method - HTTP method
 * @property {string} path - Endpoint path (may include template vars)
 * @property {Object} pathParams - Values for {param} placeholders
 * @property {Object} queryParams - Query string params
 * @property {Object} headers - Request headers
 * @property {Object|null} body - Request body
 * @property {number} expectedStatusCode - Primary expected HTTP status
 * @property {TestAssertion[]} assertions - Detailed validation rules
 * @property {string[]} tags - For filtering/grouping tests
 * @property {number} priority - 1 (highest) to 5 (lowest)
 * @property {Object} metadata - Generation provenance
 */

export class AITestGenerator {
  /**
   * @param {Object} config
   * @param {string} config.apiKey - OpenAI API key
   * @param {string} [config.model='gpt-4o'] - OpenAI model
   * @param {number} [config.maxTokens=4096] - Max response tokens
   * @param {number} [config.temperature=0.3] - Lower = more deterministic output
   * @param {number} [config.retryAttempts=3] - Retry on parse failure
   */
  constructor(config) {
    this.client = new OpenAI({ apiKey: config.apiKey });
    this.model = config.model || 'gpt-4o';
    this.maxTokens = config.maxTokens || 4096;
    this.temperature = config.temperature ?? 0.3;
    this.retryAttempts = config.retryAttempts || 3;
  }

  /**
   * Generate test cases for a single endpoint.
   *
   * @param {import('../parser/SwaggerParser.js').EndpointSpec} endpoint
   * @param {import('../extractor/SchemaExtractor.js').FieldSpec[]} fields
   * @param {Object} apiMetadata - API-level info (title, baseUrl, etc.)
   * @returns {Promise<TestCase[]>}
   */
  async generateForEndpoint(endpoint, fields, apiMetadata) {
    const prompt = this._buildPrompt(endpoint, fields, apiMetadata);

    for (let attempt = 1; attempt <= this.retryAttempts; attempt++) {
      try {
        const response = await this.client.chat.completions.create({
          model: this.model,
          max_tokens: this.maxTokens,
          temperature: this.temperature,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: this._systemPrompt() },
            { role: 'user', content: prompt },
          ],
        });

        const raw = response.choices[0].message.content;
        const parsed = JSON.parse(raw);

        if (!parsed.testCases || !Array.isArray(parsed.testCases)) {
          throw new Error('AI response missing testCases array');
        }

        return parsed.testCases.map((tc, idx) => this._normalizeTestCase(tc, endpoint, idx));
      } catch (err) {
        if (attempt === this.retryAttempts) {
          console.error(`[AITestGenerator] Failed after ${this.retryAttempts} attempts for ${endpoint.operationId}:`, err.message);
          // Return a minimal positive test case as fallback
          return [this._fallbackTestCase(endpoint)];
        }
        console.warn(`[AITestGenerator] Attempt ${attempt} failed, retrying...`);
        await this._sleep(1000 * attempt);
      }
    }

    return [];
  }

  /**
   * Build the structured prompt for a single endpoint.
   * @private
   */
  _buildPrompt(endpoint, fields, apiMetadata) {
    const fieldSummary = fields.length > 0
      ? fields.map(f => {
          const constraints = [];
          if (f.required) constraints.push('REQUIRED');
          if (f.minimum !== undefined) constraints.push(`min:${f.minimum}`);
          if (f.maximum !== undefined) constraints.push(`max:${f.maximum}`);
          if (f.minLength !== undefined) constraints.push(`minLen:${f.minLength}`);
          if (f.maxLength !== undefined) constraints.push(`maxLen:${f.maxLength}`);
          if (f.enum) constraints.push(`enum:[${f.enum.join(',')}]`);
          if (f.format) constraints.push(`format:${f.format}`);
          if (f.pattern) constraints.push(`pattern:${f.pattern}`);
          return `  - ${f.name} (${f.type}) [${constraints.join(', ')}]`;
        }).join('\n')
      : '  (no request body fields)';

    const responseSummary = Object.entries(endpoint.responses)
      .map(([code, resp]) => `  - ${code}: ${resp.description}`)
      .join('\n');

    const paramsSummary = endpoint.parameters.length > 0
      ? endpoint.parameters.map(p => `  - ${p.name} (${p.in}, ${p.required ? 'required' : 'optional'}, type:${p.schema?.type || 'string'})`).join('\n')
      : '  (no parameters)';

    return `
API: ${apiMetadata.title} (${apiMetadata.baseUrl})
Endpoint: ${endpoint.method} ${endpoint.path}
OperationId: ${endpoint.operationId}
Summary: ${endpoint.summary || 'No summary'}
Description: ${endpoint.description || 'No description'}
Deprecated: ${endpoint.deprecated}
Security: ${endpoint.security.join(', ') || 'none'}
Tags: ${endpoint.tags.join(', ') || 'none'}

Parameters:
${paramsSummary}

Request Body Fields:
${fieldSummary}

Expected Responses:
${responseSummary}

Generate a comprehensive test suite covering:
1. ONE positive "happy path" test - use realistic, semantically correct values
2. ONE test per MISSING required field (if any required fields exist)
3. ONE test per INVALID TYPE per field (string where int expected, etc.)
4. BOUNDARY VALUE tests (min-1, min, max, max+1 for numeric/string lengths)
5. AUTH tests - unauthenticated request (if security is defined), invalid token
6. BUSINESS LOGIC negatives - things that might fail at app layer (duplicate email, not found, etc.)

IMPORTANT RULES:
- Use REAL, realistic values (not "string", "value123")
- Each test must have clear, specific assertions
- Path parameters must be populated with example values
- For negative tests, specify exactly what field/condition causes the failure
- Include response time assertions (P95 < 2000ms for reads, < 5000ms for writes)
- Prioritize tests: 1=critical, 2=high, 3=medium, 4=low, 5=trivial
`;
  }

  /**
   * System prompt defining the AI's role and output contract.
   * @private
   */
  _systemPrompt() {
    return `You are an expert SDET and API Test Architect generating structured test cases for an automated test execution engine.

You MUST respond with ONLY valid JSON matching this exact schema:
{
  "testCases": [
    {
      "id": "<short-unique-id like op_tc_001>",
      "name": "<concise test name>",
      "description": "<what this test verifies and why>",
      "category": "<one of: positive | negative_missing_field | negative_invalid_type | negative_boundary | negative_auth | negative_business_logic>",
      "pathParams": { "<param>": "<value>" },
      "queryParams": { "<param>": "<value>" },
      "headers": { "Content-Type": "application/json", "<other>": "<value>" },
      "body": null or { "<field>": "<value>" },
      "expectedStatusCode": <number>,
      "assertions": [
        {
          "type": "<status_code|response_time|body_field|header|schema|not_empty|contains>",
          "field": "<optional: jsonpath like $.user.email or header name>",
          "expected": <optional: value>,
          "operator": "<optional: eq|ne|gt|lt|gte|lte|contains|matches|exists>",
          "description": "<what this assertion checks>"
        }
      ],
      "tags": ["<tag1>", "<tag2>"],
      "priority": <1-5>
    }
  ]
}

Rules:
- Always include a status_code assertion
- Always include a response_time assertion (max 2000ms for GET/DELETE, 5000ms for POST/PUT/PATCH)
- For positive tests, assert key response fields exist and have correct values
- For auth negatives, use expectedStatusCode 401
- For missing required field negatives, use 400 or 422
- For not found, use 404
- Generate between 5-15 test cases per endpoint depending on complexity
- ONLY return valid JSON, no explanation text outside the JSON`;
  }

  /**
   * Normalize raw AI-generated test case into typed TestCase.
   * @private
   */
  _normalizeTestCase(raw, endpoint, idx) {
    return {
      id: raw.id || `${endpoint.operationId}_tc_${String(idx + 1).padStart(3, '0')}`,
      operationId: endpoint.operationId,
      name: raw.name || `Test ${idx + 1} for ${endpoint.operationId}`,
      description: raw.description || '',
      category: raw.category || 'positive',
      method: endpoint.method,
      path: endpoint.path,
      pathParams: raw.pathParams || {},
      queryParams: raw.queryParams || {},
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...(raw.headers || {}),
      },
      body: raw.body || null,
      expectedStatusCode: raw.expectedStatusCode || 200,
      assertions: (raw.assertions || []).map(a => ({
        type: a.type,
        field: a.field,
        expected: a.expected,
        operator: a.operator || 'eq',
        description: a.description || '',
      })),
      tags: raw.tags || [endpoint.tags[0] || 'api'],
      priority: raw.priority || 3,
      metadata: {
        generatedBy: 'AITestGenerator',
        model: this.model,
        generatedAt: new Date().toISOString(),
        specPath: endpoint.path,
      },
    };
  }

  /**
   * Minimal fallback test case when AI generation fails.
   * @private
   */
  _fallbackTestCase(endpoint) {
    return {
      id: `${endpoint.operationId}_tc_fallback`,
      operationId: endpoint.operationId,
      name: `[FALLBACK] ${endpoint.method} ${endpoint.path} - Happy Path`,
      description: 'Minimal fallback test generated when AI generation failed',
      category: 'positive',
      method: endpoint.method,
      path: endpoint.path,
      pathParams: {},
      queryParams: {},
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: null,
      expectedStatusCode: 200,
      assertions: [
        { type: 'status_code', expected: 200, operator: 'eq', description: 'Response should be 200 OK' },
        { type: 'response_time', expected: 2000, operator: 'lte', description: 'Response within 2 seconds' },
      ],
      tags: ['fallback', 'needs-review'],
      priority: 3,
      metadata: {
        generatedBy: 'AITestGenerator-Fallback',
        model: this.model,
        generatedAt: new Date().toISOString(),
        specPath: endpoint.path,
      },
    };
  }

  _sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
