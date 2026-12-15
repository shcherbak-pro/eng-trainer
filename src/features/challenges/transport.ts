import { LIMITS, readPlan, type Plan } from './format';

export const route = '#challenges/';
const decoder = new TextDecoder('utf-8', { fatal: true });
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function shareAddress(plan: Plan, base = new URL(import.meta.env.BASE_URL, location.origin).href) {
  const bytes = new TextEncoder().encode(JSON.stringify(readPlan(plan)));
  const length = base.length + route.length + Math.ceil(bytes.length * 4 / 3);
  return { length, url: length > LIMITS.url ? '' : base + route + encode(bytes) };
}

// After JSON.parse and readPlan, the only possible object is the three-member
// envelope. Count actual members in the original JSON, skipping string content.
// Any extra member was collapsed by JSON.parse, even for escaped key spellings.
function memberCount(text: string) {
  let count = 0;
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    if (quoted && text[i] === '\\') i++;
    else if (text[i] === '"') quoted = !quoted;
    else if (!quoted && text[i] === ':') count++;
  }
  return count;
}

function parse(bytes: Uint8Array): Plan {
  if (bytes.length > LIMITS.bytes) throw new Error('Challenge exceeds the file limit.');
  let text: string;
  let value: unknown;
  try {
    text = decoder.decode(bytes);
    value = JSON.parse(text);
  }
  catch { throw new Error('This challenge is damaged or incomplete. Ask for a fresh copy.'); }
  const plan = readPlan(value);
  if (memberCount(text) !== Object.keys(plan).length) throw new Error('Repeated challenge field. Ask for a fresh copy.');
  return plan;
}

export function receiveHash(hash: string): Plan {
  if (!hash.startsWith(route) || hash.length > route.length + LIMITS.encoded) throw new Error('Link too large. Ask for a challenge file.');
  const data = hash.slice(route.length);
  if (!/^[A-Za-z0-9_-]+$/.test(data) || data.length % 4 === 1) throw new Error('Incomplete challenge link.');
  const bytes = Uint8Array.from(atob(data.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
  if (encode(bytes) !== data) throw new Error('Damaged challenge link.');
  return parse(bytes);
}

export async function receiveFile(file: File): Promise<Plan> {
  if (file.size > LIMITS.bytes) throw new Error('Choose a challenge file up to 96 KiB.');
  return parse(new Uint8Array(await file.arrayBuffer()));
}
