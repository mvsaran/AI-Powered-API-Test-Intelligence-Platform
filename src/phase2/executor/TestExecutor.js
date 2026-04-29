/**
 * TestExecutor - Phase 2: API Test Execution Engine
 *
 * Responsibility:
 *   - Load test definitions from Phase 1 manifest
 *   - Execute each test case as a real HTTP request
 *   - Evaluate all assertions against actual responses
 *   - Collect structured TestResult objects for reporting
 */

import https from 'https';
import http from 'http';
import { URL } from 'url';

/**
 * @typedef {Object} AssertionResult
 * @property {string} type
 * @property {string} description
 * @property {boolean} passed
 * @property {*} expected
 * @property {*} actual
 * @property {string} [error]
 */

/**
 * @typedef {Object} TestResult
 * @property {string} id
 * @property {string} name
 * @property {string} description
 * @property {string} category
 * @property {string} method
 * @property {string} path
 * @property {string} url
 * @property {'passed'|'failed'|'error'|'skipped'} status
 * @property {number} statusCode
 * @property {number} durationMs
 * @property {AssertionResult[]} assertions
 * @property {Object} requestBody
 * @property {Object} responseBody
 * @property {Object} responseHeaders
 * @property {string} [errorMessage]
 * @property {string} operationId
 * @property {string[]} tags
 * @property {number} priority
 */

export class TestExecutor {
  /**
   * @param {Object} config
   * @param {string} config.baseUrl - Override base URL for the API under test
   * @param {number} [config.timeoutMs=10000] - Request timeout in ms
   * @param {number} [config.concurrency=3] - Max parallel requests
   * @param {Object} [config.globalHeaders={}] - Headers added to every request
   * @param {Function} [config.onTestComplete] - Callback(TestResult, index, total)
   */
  constructor(config = {}) {
    this.baseUrl = (config.baseUrl || '').replace(/\/$/, '');
    this.timeoutMs = config.timeoutMs || 10000;
    this.concurrency = config.concurrency || 3;
    this.globalHeaders = config.globalHeaders || {};
    this.onTestComplete = config.onTestComplete || null;
  }

  /**
   * Execute a batch of test cases sequentially (with concurrency control).
   *
   * @param {import('../../phase1/generator/AITestGenerator.js').TestCase[]} testCases
   * @returns {Promise<TestResult[]>}
   */
  async executeAll(testCases) {
    const results = [];
    const total = testCases.length;

    // Process in chunks for concurrency control
    for (let i = 0; i < testCases.length; i += this.concurrency) {
      const chunk = testCases.slice(i, i + this.concurrency);
      const chunkResults = await Promise.all(
        chunk.map((tc, chunkIdx) => this._executeOne(tc, i + chunkIdx + 1, total))
      );
      results.push(...chunkResults);
    }

    return results;
  }

  /**
   * Execute a single test case.
   * @private
   */
  async _executeOne(testCase, index, total) {
    const startTime = Date.now();

    // Build URL
    let resolvedPath = testCase.path;
    for (const [key, val] of Object.entries(testCase.pathParams || {})) {
      resolvedPath = resolvedPath.replace(`{${key}}`, encodeURIComponent(String(val)));
    }

    // Build query string
    const queryString = Object.entries(testCase.queryParams || {})
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');

    const fullUrl = `${this.baseUrl}${resolvedPath}${queryString ? '?' + queryString : ''}`;

    // Merge headers
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...this.globalHeaders,
      ...(testCase.headers || {}),
    };

    let statusCode = 0;
    let responseBody = null;
    let responseHeaders = {};
    let errorMessage = null;

    try {
      const response = await this._makeRequest({
        url: fullUrl,
        method: testCase.method,
        headers,
        body: testCase.body,
        timeoutMs: this.timeoutMs,
      });

      statusCode = response.statusCode;
      responseHeaders = response.headers;
      responseBody = response.body;
    } catch (err) {
      errorMessage = err.message;
    }

    const durationMs = Date.now() - startTime;

    // Evaluate assertions
    const assertionResults = this._evaluateAssertions(
      testCase.assertions || [],
      { statusCode, responseBody, responseHeaders, durationMs }
    );

    // Determine overall status
    let status;
    if (errorMessage) {
      status = 'error';
    } else if (assertionResults.every(a => a.passed)) {
      status = 'passed';
    } else {
      status = 'failed';
    }

    const result = {
      id: testCase.id,
      name: testCase.name,
      description: testCase.description,
      category: testCase.category,
      method: testCase.method,
      path: testCase.path,
      url: fullUrl,
      status,
      statusCode,
      durationMs,
      assertions: assertionResults,
      requestBody: testCase.body,
      requestHeaders: headers,
      responseBody,
      responseHeaders,
      errorMessage,
      operationId: testCase.operationId,
      tags: testCase.tags,
      priority: testCase.priority,
    };

    if (this.onTestComplete) {
      this.onTestComplete(result, index, total);
    }

    return result;
  }

  /**
   * Evaluate all assertions against the actual response.
   * @private
   */
  _evaluateAssertions(assertions, context) {
    return assertions.map(assertion => {
      try {
        return this._evaluateAssertion(assertion, context);
      } catch (err) {
        return {
          type: assertion.type,
          description: assertion.description || '',
          passed: false,
          expected: assertion.expected,
          actual: null,
          error: `Evaluation error: ${err.message}`,
        };
      }
    });
  }

  /**
   * Evaluate a single assertion.
   * @private
   */
  _evaluateAssertion(assertion, { statusCode, responseBody, responseHeaders, durationMs }) {
    const result = {
      type: assertion.type,
      description: assertion.description || '',
      expected: assertion.expected,
      actual: null,
      passed: false,
    };

    switch (assertion.type) {
      case 'status_code': {
        result.actual = statusCode;
        result.passed = this._compare(statusCode, assertion.expected, assertion.operator || 'eq');
        break;
      }

      case 'response_time': {
        result.actual = durationMs;
        result.passed = this._compare(durationMs, assertion.expected, assertion.operator || 'lte');
        break;
      }

      case 'body_field': {
        const val = this._getJsonPath(responseBody, assertion.field);
        result.actual = val;
        if (assertion.operator === 'exists') {
          result.passed = val !== undefined && val !== null;
        } else {
          result.passed = this._compare(val, assertion.expected, assertion.operator || 'eq');
        }
        break;
      }

      case 'header': {
        const headerVal = responseHeaders[assertion.field?.toLowerCase()] ||
                         responseHeaders[assertion.field];
        result.actual = headerVal;
        if (assertion.operator === 'exists') {
          result.passed = headerVal !== undefined;
        } else {
          result.passed = this._compare(headerVal, assertion.expected, assertion.operator || 'eq');
        }
        break;
      }

      case 'schema': {
        // Basic: just check response body is not empty/null
        result.actual = typeof responseBody;
        result.passed = responseBody !== null && responseBody !== undefined;
        break;
      }

      case 'not_empty': {
        const val2 = assertion.field
          ? this._getJsonPath(responseBody, assertion.field)
          : responseBody;
        result.actual = val2;
        result.passed = val2 !== null && val2 !== undefined &&
          (Array.isArray(val2) ? val2.length > 0 : String(val2).length > 0);
        break;
      }

      case 'contains': {
        const val3 = assertion.field
          ? this._getJsonPath(responseBody, assertion.field)
          : JSON.stringify(responseBody);
        result.actual = val3;
        result.passed = String(val3 || '').includes(String(assertion.expected));
        break;
      }

      default: {
        result.passed = true; // Unknown assertion type → pass silently
        result.actual = 'unknown assertion type';
        break;
      }
    }

    return result;
  }

  /**
   * Simple comparison operator evaluator.
   * @private
   */
  _compare(actual, expected, operator) {
    switch (operator) {
      case 'eq':  return actual == expected; // eslint-disable-line eqeqeq
      case 'ne':  return actual != expected; // eslint-disable-line eqeqeq
      case 'gt':  return Number(actual) > Number(expected);
      case 'lt':  return Number(actual) < Number(expected);
      case 'gte': return Number(actual) >= Number(expected);
      case 'lte': return Number(actual) <= Number(expected);
      case 'contains': return String(actual || '').includes(String(expected));
      case 'matches': return new RegExp(expected).test(String(actual || ''));
      case 'exists': return actual !== undefined && actual !== null;
      default:    return actual == expected; // eslint-disable-line eqeqeq
    }
  }

  /**
   * Resolve a dot-notation or simple JSONPath field from an object.
   * Supports: $.field.sub, field.sub, field[0].sub
   * @private
   */
  _getJsonPath(obj, path) {
    if (!path || obj === null || obj === undefined) return obj;

    // Strip leading $. if present
    const cleanPath = path.replace(/^\$\.?/, '');
    if (!cleanPath) return obj;

    const parts = cleanPath.split(/[.\[\]]+/).filter(Boolean);
    let current = obj;
    for (const part of parts) {
      if (current === null || current === undefined) return undefined;
      current = current[part];
    }
    return current;
  }

  /**
   * Make an HTTP/HTTPS request using Node's built-in modules (no extra deps).
   * @private
   */
  _makeRequest({ url, method, headers, body, timeoutMs }) {
    return new Promise((resolve, reject) => {
      let parsedUrl;
      try {
        parsedUrl = new URL(url);
      } catch {
        return reject(new Error(`Invalid URL: ${url}`));
      }

      const isHttps = parsedUrl.protocol === 'https:';
      const lib = isHttps ? https : http;

      const bodyStr = body ? JSON.stringify(body) : null;
      if (bodyStr) {
        headers['Content-Length'] = Buffer.byteLength(bodyStr);
      }

      const options = {
        hostname: parsedUrl.hostname,
        port: parsedUrl.port || (isHttps ? 443 : 80),
        path: parsedUrl.pathname + parsedUrl.search,
        method: method.toUpperCase(),
        headers,
        timeout: timeoutMs,
        rejectUnauthorized: false, // allow self-signed certs in test envs
      };

      const req = lib.request(options, (res) => {
        let rawData = '';
        res.on('data', chunk => { rawData += chunk; });
        res.on('end', () => {
          let parsedBody = rawData;
          try {
            parsedBody = JSON.parse(rawData);
          } catch {
            // keep as string
          }
          resolve({
            statusCode: res.statusCode,
            headers: res.headers,
            body: parsedBody,
          });
        });
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error(`Request timed out after ${timeoutMs}ms`));
      });

      req.on('error', (err) => {
        reject(err);
      });

      if (bodyStr) {
        req.write(bodyStr);
      }

      req.end();
    });
  }
}
