/** Portable plans and the local library deliberately have separate readers. */
export const LIMITS = {
  steps: 12, title: 64, english: 300, translation: 2000, library: 80,
  bytes: 96 * 1024, encoded: 2700, url: 2000, qr: 620
} as const;
export const activities = { recall: 'Recall English', listen: 'Listen and repeat' };
export type Activity = keyof typeof activities;
export type Kind = 'phrase' | 'word' | 'verb';
export type Step =
  | [Activity, Kind, id: string, revision: string]
  | [Activity, 'my-word' | 'my-phrase', english: string, translation: string];
export type Plan = { version: 1; title: string; steps: Step[] };
export type Saved = {
  plan: Plan;
  // Only creator-side imported entries have a local binding. Never serialized for sharing.
  sources: (string | null)[];
  // null before Start, 0..length-1 for the active position, length only after Finish.
  position: number | null;
  completions: number;
};
export type Library = { version: 1; items: Saved[] };

const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const sourceId = /* @__PURE__ */ new RegExp('^user:' + uuid + ':entry:' + uuid + '$');
const encoder = /* @__PURE__ */ new TextEncoder();
export const byteLength = (text: string) => encoder.encode(text).length;
export const custom = (step: Step) => step[1] === 'my-word' || step[1] === 'my-phrase';

function exact(value: unknown, names: string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === names.length && names.every(key => Object.prototype.hasOwnProperty.call(value, key));
}

export function validText(value: unknown, size: number): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= size && value.trim() === value && /[^\s\p{Cf}]/u.test(value) &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069\ud800-\udfff<>]/u.test(value);
}

function readStep(step: unknown): Step {
  if (!Array.isArray(step) || step.length !== 4) throw new Error('A step is incomplete.');
  const [action, kind, first, second] = step;
  if (action !== 'recall' && action !== 'listen') throw new Error('This activity is unavailable in this version.');
  if (kind === 'my-word' || kind === 'my-phrase') {
    if (!validText(first, LIMITS.english) || !validText(second, LIMITS.translation)) throw new Error('Invalid imported text.');
    if (action === 'listen' && !/[A-Za-z]/.test(first)) throw new Error('This item has no supported spoken form.');
  } else {
    if (!['word','phrase','verb'].includes(kind) || typeof first !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(first) ||
        typeof second !== 'string' || !/^[a-f0-9]{24}$/.test(second)) throw new Error('Invalid catalogue reference.');
  }
  return [action, kind, first, second];
}

export function readPlan(value: unknown): Plan {
  if (!exact(value, ['version', 'title', 'steps']) || value.version !== 1) throw new Error('Unsupported challenge format or version.');
  if (!validText(value.title, LIMITS.title)) throw new Error('Give your challenge a short plain-text title.');
  if (!Array.isArray(value.steps) || !value.steps.length || value.steps.length > LIMITS.steps) {
    throw new Error('Choose 1 to ' + LIMITS.steps + ' steps.');
  }
  const steps = Array.from(value.steps, readStep);
  // A revision describes one item. Two revisions cannot coexist in one plan.
  const unique = new Set(steps.map(step => JSON.stringify(custom(step) ? step.slice(1) : step.slice(1, 3))));
  if (unique.size !== steps.length) throw new Error('Choose each item once. You can repeat the whole challenge after finishing.');
  const plan = { version: 1 as const, title: value.title, steps };
  if (byteLength(JSON.stringify(plan)) > LIMITS.bytes) throw new Error('This challenge is too large. Remove some steps.');
  return plan;
}

export const samePlan = (a: Plan, b: Plan) => JSON.stringify(a) === JSON.stringify(b);

export function readLibrary(raw: unknown): Library {
  if (!exact(raw, ['version','items']) || raw.version !== 1 || !Array.isArray(raw.items) ||
      !raw.items.length || raw.items.length > LIMITS.library) throw new Error('Unsupported challenge library.');
  const seen = new Set<string>();
  const items = Array.from(raw.items, item => {
    if (!exact(item, ['plan','sources','position','completions'])) throw new Error('Invalid challenge record.');
    const plan = readPlan(item.plan);
    const key = JSON.stringify(plan);
    if (seen.has(key)) throw new Error('Duplicate plan.');
    seen.add(key);
    const { sources, position, completions } = item;
    if (!Array.isArray(sources) || sources.length !== plan.steps.length ||
        new Set(sources.filter(Boolean)).size !== sources.filter(Boolean).length ||
        plan.steps.some((step, i) => sources[i] !== null && (!custom(step) || typeof sources[i] !== 'string' || !sourceId.test(sources[i])))) {
      throw new Error('Invalid challenge sources.');
    }
    if (typeof completions !== 'number' || !Number.isSafeInteger(completions) || completions < 0 ||
        (position === null && completions !== 0) ||
        (position !== null && (typeof position !== 'number' || !Number.isInteger(position) || position < 0 || position > plan.steps.length)) ||
        (position === plan.steps.length && !completions)) throw new Error('Invalid challenge progress.');
    return { plan, sources: [...sources], position, completions };
  });
  return { version: 1, items };
}
