// Build-only, deliberately narrower than a general content migration engine.
import { isDeepStrictEqual } from 'node:util';
const fields = {
  phrases: ['translation', 'transcription', 'examples'],
  wordIndex: ['meaning', 'transcription', 'pronunciation', 'examples'],
  irregularVerbs: ['translation', 'transcription', 'transcriptionSource', 'examples', 'commonAlternatives'],
  patterns: ['translation', 'transcription'],
  answers: ['translation']
};
const exactKeys = (value, expected) => value && typeof value === 'object' && !Array.isArray(value) && isDeepStrictEqual(Object.keys(value).sort(), [...expected].sort());
const fail = message => { throw new Error(`Invalid content correction: ${message}`); };

export function applyContentCorrections(sourcePacks, changes) {
  const packs = structuredClone(sourcePacks);
  const visited = new Set();
  for (const change of changes) {
    if (!exactKeys(change, ['pack', 'collection', 'id', 'field', 'old', 'value', 'reason', 'provenance'])) fail('expected pack, collection, id, field, old, value, reason and provenance');
    for (const name of ['pack', 'collection', 'id', 'field', 'reason']) if (typeof change[name] !== 'string' || !change[name].trim()) fail(`${name} must be nonempty text`);
    const { pack: packId, collection, id, field, old, value, provenance } = change;
    if (!fields[collection]?.includes(field)) fail(`${collection}.${field} is not a permitted correction field; identities and spoken targets are immutable`);
    const key = `${packId}/${collection}/${id}/${field}`;
    if (visited.has(key)) fail(`${key}: duplicate correction`);
    visited.add(key);
    if (!exactKeys(old, old?.present === true ? ['present', 'value'] : ['present']) || typeof old.present !== 'boolean') fail(`${key}: old must explicitly state presence and the previous value`);
    if (!exactKeys(provenance, ['source', 'method', 'status', 'accent'])) fail(`${key}: provenance must name source, method, status and accent`);
    for (const name of ['source', 'method', 'status', 'accent']) if (typeof provenance[name] !== 'string' || !provenance[name].trim()) fail(`${key}: incomplete provenance`);
    if (!['source-checked', 'editorial', 'withheld-unverified'].includes(provenance.status)) fail(`${key}: unsupported provenance status`);
    const pack = packs.find(item => item.id === packId);
    const matches = pack?.content[collection]?.filter((item, index) => item.id === id || (!item.id && ['patterns', 'answers'].includes(collection) && id === `@${index}`)) ?? [];
    if (matches.length !== 1) fail(`${key}: expected exactly one existing record in the named pack`);
    const row = matches[0];
    if (Object.hasOwn(row, field) !== old.present || (old.present && !isDeepStrictEqual(row[field], old.value))) fail(`${key}: old value does not match the released source`);
    if (isDeepStrictEqual(row[field], value) && old.present) fail(`${key}: correction changes nothing`);
    if (field === 'examples') {
      if (!Array.isArray(value) || !value.length || value.some(example => !exactKeys(example, ['en', 'ua']) || typeof example.en !== 'string' || !example.en.trim() || typeof example.ua !== 'string' || !example.ua.trim())) fail(`${key}: examples need English and Ukrainian text`);
      const previousEnglish = row.examples?.map(item => item.en) ?? (row.example ? [row.example] : []);
      if (collection !== 'irregularVerbs' && !isDeepStrictEqual(previousEnglish, value.map(item => item.en))) fail(`${key}: example English could be a spoken target and must not change`);
    } else if (field === 'commonAlternatives') {
      if (!Array.isArray(value) || value.length) fail(`${key}: only removal of misfiled instructional labels is supported`);
    } else if (typeof value !== 'string') fail(`${key}: corrected value must be text`);
    if (['translation', 'meaning'].includes(field) && !value.trim()) fail(`${key}: ${field} must be nonempty text`);
    if (field === 'transcriptionSource' && (value !== 'eng-content-quality-01' || provenance.status !== 'source-checked')) fail(`${key}: unsupported pronunciation provenance`);
    row[field] = structuredClone(value);
  }
  return packs;
}
