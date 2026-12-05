// Structural validation for the eligibility rule DSL. This file never executes
// rules (no eval, no dynamic property access); evaluation lives in S2.
//
// Group node:     { id, all: [node, ...] }  or  { id, any: [node, ...] }
// Condition node: { id, field, op, value?, source: { text } }

import { MAX_RULE_DEPTH, RULE_FIELD_PATHS, RULE_OPERATORS } from '../schemes.constants.js';

const CHECK_ID_PATTERN = /^[A-Z][A-Z0-9_]*(\.[A-Z][A-Z0-9_]*)*$/;
const PATH_SEGMENT_PATTERN = /^[A-Za-z][A-Za-z0-9]*$/;
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

const GROUP_KEYS = new Set(['id', 'all', 'any']);
const CONDITION_KEYS = new Set(['id', 'field', 'op', 'value', 'source']);

const isPlainObject = (v) =>
  v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;

const isPrimitive = (v) =>
  typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v));

/**
 * Returns true when `path` is a dot-separated identifier path with no
 * prototype-polluting segments. Does not check the allowlist.
 */
export function isSafeFieldPath(path) {
  if (typeof path !== 'string' || path.length === 0 || path.length > 100) return false;
  return path.split('.').every((seg) => PATH_SEGMENT_PATTERN.test(seg) && !FORBIDDEN_SEGMENTS.has(seg));
}

/**
 * Validates a rule tree.
 * @param {unknown} rule
 * @param {{ allowedFields?: readonly string[], maxDepth?: number }} [options]
 * @returns {{ valid: boolean, errors: { path: string, message: string }[], checkIds: string[] }}
 */
export function validateRule(rule, options = {}) {
  const allowedFields = new Set(options.allowedFields ?? RULE_FIELD_PATHS);
  const maxDepth = options.maxDepth ?? MAX_RULE_DEPTH;
  const errors = [];
  const seenIds = new Set();
  const checkIds = [];

  const fail = (path, message) => errors.push({ path, message });

  const visitId = (node, path) => {
    if (typeof node.id !== 'string' || !CHECK_ID_PATTERN.test(node.id)) {
      fail(path, 'id must be an upper-case dotted identifier, e.g. "NOS.INCOME_MAX"');
      return;
    }
    if (seenIds.has(node.id)) fail(path, `duplicate check id "${node.id}"`);
    seenIds.add(node.id);
    checkIds.push(node.id);
  };

  const visit = (node, path, depth) => {
    if (!isPlainObject(node)) {
      fail(path, 'rule node must be a plain object');
      return;
    }
    if (depth > maxDepth) {
      fail(path, `rule nesting exceeds maximum depth of ${maxDepth}`);
      return;
    }

    const hasAll = Object.hasOwn(node, 'all');
    const hasAny = Object.hasOwn(node, 'any');
    const isGroup = hasAll || hasAny;

    if (isGroup) {
      if (hasAll && hasAny) {
        fail(path, 'group must use exactly one of "all" or "any"');
        return;
      }
      for (const key of Object.keys(node)) {
        if (!GROUP_KEYS.has(key)) fail(path, `unsupported group property "${key}"`);
      }
      visitId(node, path);
      const key = hasAll ? 'all' : 'any';
      const children = node[key];
      if (!Array.isArray(children)) {
        fail(`${path}.${key}`, 'group children must be an array');
        return;
      }
      if (children.length === 0) {
        fail(`${path}.${key}`, 'empty groups are not allowed');
        return;
      }
      children.forEach((child, i) => visit(child, `${path}.${key}[${i}]`, depth + 1));
      return;
    }

    for (const key of Object.keys(node)) {
      if (!CONDITION_KEYS.has(key)) fail(path, `unsupported condition property "${key}"`);
    }
    visitId(node, path);

    if (!isSafeFieldPath(node.field)) {
      fail(path, 'field must be a safe dotted path');
    } else if (!allowedFields.has(node.field)) {
      fail(path, `field "${node.field}" is not an allowed rule field`);
    }

    if (!isPlainObject(node.source) || typeof node.source.text !== 'string' || node.source.text.trim() === '') {
      fail(path, 'source.text is required');
    }

    if (!RULE_OPERATORS.includes(node.op)) {
      fail(path, `unsupported operator "${String(node.op)}"`);
      return;
    }

    const hasValue = Object.hasOwn(node, 'value');
    switch (node.op) {
      case 'exists':
        if (hasValue) fail(path, '"exists" does not take a value');
        break;
      case 'equals':
        if (!hasValue || !isPrimitive(node.value)) fail(path, '"equals" requires a string, number or boolean value');
        break;
      case 'gte':
      case 'lte':
        if (!hasValue || typeof node.value !== 'number' || !Number.isFinite(node.value)) {
          fail(path, `"${node.op}" requires a finite number value`);
        }
        break;
      case 'in':
        if (!hasValue || !Array.isArray(node.value) || node.value.length === 0 || !node.value.every(isPrimitive)) {
          fail(path, '"in" requires a non-empty array of string, number or boolean values');
        }
        break;
      default:
        break;
    }
  };

  visit(rule, 'rules', 1);
  return { valid: errors.length === 0, errors, checkIds };
}
