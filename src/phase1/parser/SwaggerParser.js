/**
 * SwaggerParser - Phase 1: OpenAPI/Swagger Document Parser
 *
 * Responsibility:
 *   - Load and validate OpenAPI 2.x / 3.x specs (JSON or YAML)
 *   - Dereference all $ref pointers into a flat, traversable structure
 *   - Extract all endpoints with their HTTP methods, parameters, request bodies, and response schemas
 *   - Normalize OpenAPI 2 and OpenAPI 3 into a unified internal EndpointSpec format
 *
 * Output feeds into: SchemaExtractor → AITestGenerator
 */

import SwaggerParserLib from '@apidevtools/swagger-parser';
import fs from 'fs';
import path from 'path';
import yaml from 'js-yaml';

/**
 * @typedef {Object} ParameterSpec
 * @property {string} name
 * @property {'path'|'query'|'header'|'body'|'cookie'} in
 * @property {boolean} required
 * @property {Object} schema - JSON Schema fragment
 * @property {string} [description]
 */

/**
 * @typedef {Object} EndpointSpec
 * @property {string} operationId - Unique operation identifier
 * @property {string} path - e.g. /pets/{id}
 * @property {'GET'|'POST'|'PUT'|'PATCH'|'DELETE'|'OPTIONS'|'HEAD'} method
 * @property {string[]} tags
 * @property {string} summary
 * @property {string} description
 * @property {ParameterSpec[]} parameters
 * @property {Object|null} requestBody - Dereferenced request body schema (if any)
 * @property {Object} responses - Map of status code → response schema
 * @property {string[]} security - Security scheme names applied
 * @property {boolean} deprecated
 */

export class SwaggerParser {
  /**
   * @param {string} specPath - Absolute or relative path to the spec file
   */
  constructor(specPath) {
    this.specPath = path.resolve(specPath);
    this.api = null;
    this.rawSpec = null;
  }

  /**
   * Load, validate, and dereference the OpenAPI spec.
   * @returns {Promise<void>}
   */
  async load() {
    if (!fs.existsSync(this.specPath)) {
      throw new Error(`Spec file not found: ${this.specPath}`);
    }

    // Validate and dereference all $ref pointers
    this.api = await SwaggerParserLib.dereference(this.specPath);

    // Keep raw for metadata extraction
    const raw = fs.readFileSync(this.specPath, 'utf-8');
    this.rawSpec = this.specPath.endsWith('.yaml') || this.specPath.endsWith('.yml')
      ? yaml.load(raw)
      : JSON.parse(raw);
  }

  /**
   * Returns the spec version: 'openapi3' | 'swagger2'
   * @returns {'openapi3'|'swagger2'}
   */
  getSpecVersion() {
    if (this.api.openapi) return 'openapi3';
    if (this.api.swagger) return 'swagger2';
    throw new Error('Unknown API spec format. Must be OpenAPI 3.x or Swagger 2.x');
  }

  /**
   * Extracts the base URL from the spec.
   * @returns {string}
   */
  getBaseUrl() {
    const version = this.getSpecVersion();
    if (version === 'openapi3') {
      const server = this.api.servers?.[0];
      return server?.url || '';
    } else {
      const scheme = (this.api.schemes || ['https'])[0];
      return `${scheme}://${this.api.host}${this.api.basePath || ''}`;
    }
  }

  /**
   * Extract all endpoints from the parsed spec.
   * Normalizes both OAS 2 and OAS 3 into unified EndpointSpec objects.
   * @returns {EndpointSpec[]}
   */
  extractEndpoints() {
    if (!this.api) throw new Error('Call load() before extractEndpoints()');

    const endpoints = [];
    const paths = this.api.paths || {};
    const version = this.getSpecVersion();

    for (const [pathStr, pathItem] of Object.entries(paths)) {
      // Path-level shared parameters
      const pathLevelParams = this._normalizeParams(pathItem.parameters || [], version);

      const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'];

      for (const method of HTTP_METHODS) {
        const operation = pathItem[method];
        if (!operation) continue;

        const opParams = this._normalizeParams(operation.parameters || [], version);

        // Merge path-level + operation-level parameters (op-level wins)
        const mergedParams = this._mergeParameters(pathLevelParams, opParams);

        const requestBody = version === 'openapi3'
          ? this._extractRequestBodyOAS3(operation.requestBody)
          : this._extractRequestBodyOAS2(mergedParams);

        // Remove body params for OAS2 since we extract them separately
        const filteredParams = version === 'swagger2'
          ? mergedParams.filter(p => p.in !== 'body' && p.in !== 'formData')
          : mergedParams;

        endpoints.push({
          operationId: operation.operationId || this._generateOperationId(method, pathStr),
          path: pathStr,
          method: method.toUpperCase(),
          tags: operation.tags || [],
          summary: operation.summary || '',
          description: operation.description || '',
          parameters: filteredParams,
          requestBody,
          responses: this._normalizeResponses(operation.responses || {}, version),
          security: this._extractSecurity(operation.security, this.api.security),
          deprecated: operation.deprecated || false,
        });
      }
    }

    return endpoints;
  }

  /**
   * Extracts global authentication/security schemes from the spec.
   * @returns {Object} Map of scheme name → scheme definition
   */
  getSecuritySchemes() {
    const version = this.getSpecVersion();
    if (version === 'openapi3') {
      return this.api.components?.securitySchemes || {};
    } else {
      return this.api.securityDefinitions || {};
    }
  }

  /**
   * Returns API-level metadata.
   */
  getMetadata() {
    return {
      title: this.api.info?.title || 'Unknown API',
      version: this.api.info?.version || '0.0.0',
      description: this.api.info?.description || '',
      baseUrl: this.getBaseUrl(),
      specVersion: this.getSpecVersion(),
      specFile: this.specPath,
    };
  }

  // ─── Private Helpers ────────────────────────────────────────────────────────

  _normalizeParams(params, version) {
    return (params || []).map(p => ({
      name: p.name,
      in: p.in,
      required: p.required === true || p.in === 'path',
      schema: version === 'openapi3'
        ? (p.schema || { type: 'string' })
        : { type: p.type, format: p.format, enum: p.enum, minimum: p.minimum, maximum: p.maximum },
      description: p.description || '',
    }));
  }

  _mergeParameters(pathLevel, opLevel) {
    const map = new Map();
    for (const p of pathLevel) map.set(`${p.in}:${p.name}`, p);
    for (const p of opLevel) map.set(`${p.in}:${p.name}`, p); // op-level overrides
    return Array.from(map.values());
  }

  _extractRequestBodyOAS3(requestBody) {
    if (!requestBody) return null;
    const content = requestBody.content || {};
    const jsonContent = content['application/json'] || content['*/*'] || Object.values(content)[0];
    return {
      required: requestBody.required || false,
      description: requestBody.description || '',
      schema: jsonContent?.schema || null,
      contentType: Object.keys(content)[0] || 'application/json',
    };
  }

  _extractRequestBodyOAS2(params) {
    const bodyParam = params.find(p => p.in === 'body');
    if (bodyParam) {
      return {
        required: bodyParam.required,
        description: bodyParam.description,
        schema: bodyParam.schema,
        contentType: 'application/json',
      };
    }
    const formParams = params.filter(p => p.in === 'formData');
    if (formParams.length > 0) {
      return {
        required: formParams.some(p => p.required),
        description: 'Form data body',
        schema: {
          type: 'object',
          properties: Object.fromEntries(formParams.map(p => [p.name, p.schema])),
          required: formParams.filter(p => p.required).map(p => p.name),
        },
        contentType: 'application/x-www-form-urlencoded',
      };
    }
    return null;
  }

  _normalizeResponses(responses, version) {
    const normalized = {};
    for (const [code, resp] of Object.entries(responses)) {
      if (version === 'openapi3') {
        const jsonContent = resp.content?.['application/json'];
        normalized[code] = {
          description: resp.description || '',
          schema: jsonContent?.schema || null,
        };
      } else {
        normalized[code] = {
          description: resp.description || '',
          schema: resp.schema || null,
        };
      }
    }
    return normalized;
  }

  _extractSecurity(operationSecurity, globalSecurity) {
    const sec = operationSecurity ?? globalSecurity ?? [];
    return sec.flatMap(obj => Object.keys(obj));
  }

  _generateOperationId(method, pathStr) {
    const sanitized = pathStr
      .replace(/\//g, '_')
      .replace(/[{}]/g, '')
      .replace(/^_/, '');
    return `${method}_${sanitized}`.toLowerCase();
  }
}
