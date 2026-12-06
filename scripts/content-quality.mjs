// Deterministic reporting, not a pronunciation oracle. Never rewrites learning data.
import { createHash } from 'node:crypto';

export const plainPhrasePlaceholders = new Map([
  ['topic-work-life-balance-005-a-balanced-person-usually-ma', '/a balanced person usually makes better decisions/'],
  ['topic-communication-in-distributed-t-002-a-short-written-update-can-s', '/a short written update can save a long meeting/']
]);
const soundCharacters = /^[ abdefghijklmnoprstuvwzɑɒæɐɜɞəɛɪɨʊʌɔɚɝɡŋɲθðʃʒʔɹɾɫʍʰʲːˑˈˌ.,()\-‿̩̯̃͡]+$/u;
const forms = verb => [verb.base, verb.pastSimple, verb.pastParticiple];
const splitForms = value => value.split(/[\/,]/).map(part => part.trim()).filter(Boolean);
export const recordKey = (pack, kind, row, index) => `${pack}/${kind}/${typeof row === 'object' && row.id ? row.id : '@' + index}`;
export const valueHash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const targetOf = (kind, row) => typeof row === 'string' ? row : kind === 'phrases' ? row.phrase : kind === 'wordIndex' ? row.term : kind === 'irregularVerbs' ? forms(row).join(' / ') : kind === 'patterns' ? row.formula : kind === 'answers' ? row.answer : row.title;
const normalized = value => value.normalize('NFKC').toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();

/** Match known authored provenance and exact templates; spelling equality alone is never evidence. */
export function knownPlaceholder(pack, kind, row, text) {
  if (pack === 'logical-200' && kind === 'irregularVerbs' && row.verbSet === 'logical-200' && /^iv200-\d{3}-/.test(row.id) && row.transcriptionSource !== 'eng-content-quality-01') {
    return text === forms(row).map(form => `${form} /${form}/`).join(' — ');
  }
  const id = row.id?.replace(/^word-/, '');
  return ['personal-topics', 'workplace-topics'].includes(pack) && plainPhrasePlaceholders.get(id) === text;
}

export function transcriptionState(pack, kind, row) {
  const text = String(row.transcription ?? row.pronunciation ?? '').trim();
  if (!text) return { state: 'missing', text, reason: 'No supplied transcription.' };
  if (knownPlaceholder(pack, kind, row, text)) return { state: 'placeholder', text, reason: 'Exact known source template, not spelling equality.' };
  // The original word index also uses pronunciation for plain display text, without IPA delimiters.
  if (kind === 'wordIndex' && !row.transcription && !text.startsWith('/')) return { state: 'missing', text, reason: 'Legacy pronunciation field contains ordinary display text, not delimited IPA.' };
  let sounds;
  if (kind === 'irregularVerbs') {
    const pieces = text.split(' — ');
    if (pieces.length !== 3) return { state: 'invalid-format', text, reason: 'Expected three labelled principal forms.' };
    sounds = [];
    for (let index = 0; index < 3; index++) {
      const prefix = `${forms(row)[index]} /`;
      if (!pieces[index].startsWith(prefix) || !pieces[index].endsWith('/')) return { state: 'form-mismatch', text, reason: 'Written form and transcription label do not correspond.' };
      const sound = pieces[index].slice(prefix.length, -1).trim();
      if (splitForms(forms(row)[index]).length !== sound.split(',').length) return { state: 'form-mismatch', text, reason: 'Each spelling alternative needs one corresponding comma-separated transcription.' };
      sounds.push(sound);
    }
  } else {
    if (!/^\/[^/]+\/$/u.test(text)) return { state: 'invalid-format', text, reason: 'Expected one nonempty phonemic transcription between slash delimiters.' };
    sounds = [text.slice(1, -1)];
  }
  if (sounds.some(sound => !sound || !soundCharacters.test(sound))) return { state: 'invalid-symbols', text, reason: 'Contains characters outside the documented broad-English transcription inventory; inspect for ordinary spelling.' };
  return { state: 'format-admissible', text, reason: 'Formatting only; this does not establish linguistic accuracy or connected-speech validity.' };
}

export function auditContent(built, { assessments = [] } = {}) {
  const issues = [];
  const entries = [];
  const byPack = {};
  const byType = {};
  const pronunciation = {};
  const duplicates = new Map();
  const assessmentMap = new Map(assessments.map(item => [item.key, item]));
  const add = (entry, severity, category, field, reason) => issues.push({ key: entry.key, pack: entry.pack, kind: entry.kind, id: entry.id, severity, category, field, reason });
  for (const { pack } of built.assets) {
    byPack[pack.id] = { entries: 0, byType: {}, defects: {} };
    for (const [kind, rows] of Object.entries(pack.content)) for (const [index, row] of rows.entries()) {
      const entry = { key: recordKey(pack.id, kind, row, index), pack: pack.id, kind, id: row.id ?? null, index, target: targetOf(kind, row) };
      entries.push(entry);
      byType[kind] = (byType[kind] ?? 0) + 1;
      byPack[pack.id].entries++;
      byPack[pack.id].byType[kind] = (byPack[pack.id].byType[kind] ?? 0) + 1;
      if (typeof row === 'string' || kind === 'topics') continue;
      const meaning = kind === 'wordIndex' ? row.meaning : row.translation;
      if (!meaning?.trim()) add(entry, 'error', 'missing-translation', kind === 'wordIndex' ? 'meaning' : 'translation', 'Required learning translation is empty.');
      if (!entry.target?.trim()) add(entry, 'error', 'missing-target', 'target', 'Required learning text is empty.');
      const result = transcriptionState(pack.id, kind, row);
      entry.transcription = result;
      pronunciation[kind] ??= {};
      pronunciation[kind][result.state] = (pronunciation[kind][result.state] ?? 0) + 1;
      // An unsupported symbol can be an accent/allophone rather than a proven error.
      // The exact known templates and hash-bound editorial findings establish definite faults.
      if (result.state !== 'format-admissible') add(entry, ['missing', 'invalid-symbols'].includes(result.state) ? 'warning' : 'error', `transcription-${result.state}`, kind === 'wordIndex' ? 'transcription/pronunciation' : 'transcription', result.reason);
      if (row.transcription && row.pronunciation?.startsWith('/') && row.transcription !== row.pronunciation) add(entry, 'error', 'conflicting-transcription-fields', 'pronunciation', 'Two supplied IPA fields disagree.');
      for (const [at, example] of (row.examples ?? []).entries()) {
        if (!example.ua?.trim()) add(entry, 'warning', 'missing-example-translation', `examples.${at}.ua`, 'Example has no Ukrainian translation.');
        else if ((example.en.length > 15 && example.ua.includes(example.en)) || (entry.target.length > 20 && example.ua.includes(entry.target))) add(entry, 'error', 'untranslated-example', `examples.${at}.ua`, 'The Ukrainian field repeats the English example or its full English opening sentence.');
      }
      if (kind === 'phrases' && row.example && !row.examples?.some(example => example.en === row.example)) add(entry, 'warning', 'missing-example-translation', 'example', 'Legacy single example has no explicitly associated Ukrainian translation.');
      if (pack.id === 'logical-200' && kind === 'irregularVerbs') {
        const templates = [`I need to ${row.base} it before the meeting.`, `I ${row.pastSimple} it yesterday, and now it is ready.`];
        row.examples.forEach((example, at) => { if (example.en === templates[at]) add(entry, 'error', 'template-example', `examples.${at}.en`, 'Known context-free generated template; verb valency and meaning were not checked.'); });
      }
      if (meaning && /[a-z]{3,}/i.test(meaning.replace(/\b(?:AI|API|LLM|RAG|JSON|HTTP|Azure|Angular|Microsoft|OpenAI|GitHub|NET|CI|CD|STAR|PREP)\b/g, ''))) add(entry, 'warning', 'mixed-language-translation', kind === 'wordIndex' ? 'meaning' : 'translation', 'English words remain in the translation; loanwords, product names and technical terms need contextual review.');
      const group = `${kind}:${normalized(kind === 'irregularVerbs' ? row.base : entry.target)}`;
      const same = duplicates.get(group) ?? [];
      same.push({ key: entry.key, meaning, target: entry.target }); duplicates.set(group, same);
      const assessment = assessmentMap.get(entry.key);
      if (assessment) for (const finding of assessment.findings) {
        if (finding.valueHash && (!Object.hasOwn(row, finding.field) || valueHash(row[finding.field]) !== finding.valueHash)) continue;
        add(entry, finding.severity, finding.category, finding.field, finding.reason);
      }
    }
  }
  const repeatedTargets = [...duplicates.values()].filter(rows => rows.length > 1).map(rows => ({ entries: rows, conflictingValues: new Set(rows.map(row => row.meaning)).size > 1 }));
  for (const group of repeatedTargets) for (const record of group.entries) {
    const entry = entries.find(item => item.key === record.key);
    add(entry, 'warning', group.conflictingValues ? 'repeated-target-different-meaning' : 'repeated-target', 'target', 'Distinct IDs share display text. Do not merge identities; inspect context and meaning.');
  }
  const categories = {};
  const defectsByType = {};
  for (const issue of issues) {
    categories[issue.category] ??= { severity: issue.severity, findings: 0, entries: new Set() };
    categories[issue.category].findings++;
    categories[issue.category].entries.add(issue.key);
    byPack[issue.pack].defects[issue.category] = (byPack[issue.pack].defects[issue.category] ?? 0) + 1;
    defectsByType[issue.kind] ??= {};
    defectsByType[issue.kind][issue.category] = (defectsByType[issue.kind][issue.category] ?? 0) + 1;
  }
  // A syntactically admissible field can still be a manually confirmed mixed-notation fault.
  // Keep that distinction visible instead of reporting it as valid coverage.
  const transcriptionCoverage = {};
  for (const entry of entries.filter(row => row.transcription)) {
    const counts = transcriptionCoverage[entry.kind] ??= { total: 0, missing: 0, knownInvalid: 0, formatAdmissibleUnflagged: 0, needsNotationReview: 0 };
    counts.total++;
    const invalid = issues.some(issue => issue.key === entry.key && issue.severity === 'error' && /^(transcription|pronunciation)/.test(issue.field));
    const bucket = invalid ? 'knownInvalid' : entry.transcription.state === 'missing' ? 'missing' : entry.transcription.state === 'format-admissible' ? 'formatAdmissibleUnflagged' : 'needsNotationReview';
    counts[bucket]++;
  }
  return {
    schemaVersion: 1, scope: { packs: built.assets.length, entries: entries.length, navigationBlocks: built.manifest.blocks.length, recordsIncludingBlocks: entries.length + built.manifest.blocks.length },
    byType, byPack, defectsByType, transcriptionByType: pronunciation, transcriptionCoverage,
    categories: Object.fromEntries(Object.entries(categories).sort().map(([key, value]) => [key, { ...value, entries: value.entries.size }])),
    definiteErrors: issues.filter(issue => issue.severity === 'error').length, warnings: issues.filter(issue => issue.severity === 'warning').length,
    entries, repeatedTargets, issues,
    limits: ['Schema/reference integrity is checked by the existing shared content parser before this audit.', 'Format-admissible is not a claim of correct pronunciation. Source verification and editorial assessments are separate.', 'Missing IPA remains explicit. No sentence IPA is inferred by concatenating dictionary words.', 'Repeated text and differing meanings are review warnings, never automatic merges.']
  };
}
