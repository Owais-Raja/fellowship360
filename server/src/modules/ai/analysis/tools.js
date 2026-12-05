import { z } from 'zod';
import { AppError } from '../../../shared/errors.js';

export const invalidOutput = () => new AppError({ statusCode: 503, code: 'AI_INVALID_OUTPUT', message: 'AI returned an unsupported analysis; manual review remains available.' });

export const analysisTools = ['readEvidence', 'readRuleChecks'].map((name) => {
  const key = name === 'readEvidence' ? 'evidenceIds' : 'checkIds';
  return {
    name,
    description: `Read authorized ${key} from the current immutable snapshot only.`,
    parameters: { type: 'object', properties: { [key]: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50 } }, required: [key], additionalProperties: false }
  };
});

export function createSnapshotTools(snapshot) {
  const evidence = new Map(snapshot.evidence.map((item) => [item.id, item]));
  const checks = new Map(snapshot.ruleChecks.map((item) => [item.checkId, item]));
  if (evidence.size !== snapshot.evidence.length || checks.size !== snapshot.ruleChecks.length || [...evidence.keys(), ...checks.keys()].some((id) => typeof id !== 'string' || !id)) {
    throw invalidOutput();
  }
  return (call) => {
    const key = call.name === 'readEvidence' ? 'evidenceIds' : call.name === 'readRuleChecks' ? 'checkIds' : null;
    if (!key) throw invalidOutput();
    const parsed = z.object({ [key]: z.array(z.string().min(1)).min(1).max(50) }).strict().safeParse(call.arguments);
    if (!parsed.success) throw invalidOutput();
    const ids = parsed.data[key];
    const registry = key === 'evidenceIds' ? evidence : checks;
    if (ids.some((id) => !registry.has(id))) throw invalidOutput();
    return { data: structuredClone(ids.map((id) => registry.get(id))), trace: { name: call.name, [key]: ids } };
  };
}
