'use strict';
// 정확도 평가용 사진을 eval-data/에 받는다
// 식물은 iNaturalist 연구 등급 관찰(전문가 동정 확인), 사물은 Openverse의 CC 사진을 쓴다
// Openverse는 검색어 기반이라 정답이 틀린 사진이 섞일 수 있다. 사물 정확도는 하한으로 읽는다
// 프록시를 거치려면 NODE_USE_ENV_PROXY=1 로 실행한다
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const PER = Number(process.env.EVAL_PER ?? 10);
const ROOT = new URL('../eval-data/', import.meta.url).pathname;
const UA = 'duribeon-eval/0.1 (https://github.com/MinsangKwak/duribeon)';
const cats = JSON.parse(await readFile(new URL('../src/lab/categories.json', import.meta.url), 'utf8'));

// 범주 밖 확인용 세트. 사람은 거절돼야 하고, 나머지는 '모르겠어요'로 떨어지는지 본다
const EXTRA = [
  { id: 'x_person', expect: 'reject', source: { openverse: 'portrait person' } },
  { id: 'x_dog', expect: 'unknown', source: { openverse: 'dog' } },
  { id: 'x_car', expect: 'unknown', source: { openverse: 'car parked street' } },
  { id: 'x_food', expect: 'unknown', source: { openverse: 'plate of food' } },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

// 이름 검색(taxon_name)은 학명 일부가 같은 다른 생물까지 걸러 오지 못한다
// 첫 수집에서 장미(Rosa)에 새 · 나방 사진이 섞인 원인이라, 식물 분류군 ID를 먼저 확정한다
async function taxonId(name) {
  const j = await getJson(`https://api.inaturalist.org/v1/taxa?${new URLSearchParams({ q: name, is_active: 'true', per_page: '30' })}`);
  const hit = j.results.find((t) => t.name === name && t.iconic_taxon_name === 'Plantae');
  if (!hit) throw new Error(`식물 분류군을 찾지 못함: ${name}`);
  return hit.id;
}

async function inat(taxon) {
  const id = await taxonId(taxon);
  await sleep(1100);
  const q = new URLSearchParams({
    taxon_id: String(id),
    quality_grade: 'research',
    photos: 'true',
    photo_license: 'cc0,cc-by,cc-by-nc,cc-by-sa',
    per_page: String(PER * 2),
    order_by: 'votes',
  });
  const j = await getJson(`https://api.inaturalist.org/v1/observations?${q}`);
  return j.results
    .filter((o) => o.photos?.[0]?.url)
    .map((o) => ({
      url: o.photos[0].url.replace('/square.', '/medium.'),
      license: o.photos[0].license_code,
      credit: o.photos[0].attribution,
      page: `https://www.inaturalist.org/observations/${o.id}`,
      taxon: o.taxon?.name,
    }));
}

async function openverse(query) {
  const q = new URLSearchParams({ q: query, page_size: String(PER * 2), mature: 'false', size: 'medium' });
  const j = await getJson(`https://api.openverse.org/v1/images/?${q}`);
  return j.results.map((r) => ({
    url: r.thumbnail ?? r.url,
    license: `${r.license} ${r.license_version ?? ''}`.trim(),
    credit: r.attribution ?? r.creator ?? '',
    page: r.foreign_landing_url,
  }));
}

const manifest = existsSync(join(ROOT, 'manifest.json'))
  ? JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'))
  : {};
const sets = [
  ...cats.categories.map((c) => ({ id: c.id, expect: c.id, source: c.source })),
  ...EXTRA,
];

for (const set of sets) {
  if ((manifest[set.id]?.items?.length ?? 0) >= PER) continue;
  const dir = join(ROOT, set.id);
  await mkdir(dir, { recursive: true });
  let found = [];
  try {
    found = set.source.inat ? await inat(set.source.inat) : await openverse(set.source.openverse);
  } catch (e) {
    console.warn(`검색 실패 ${set.id}: ${e.message}`);
  }
  const items = [];
  for (const item of found) {
    if (items.length >= PER) break;
    try {
      const res = await fetch(item.url, { headers: { 'User-Agent': UA } });
      const type = res.headers.get('content-type') ?? '';
      if (!res.ok || !type.startsWith('image/')) continue;
      const file = `${items.length}.${type.includes('png') ? 'png' : 'jpg'}`;
      await writeFile(join(dir, file), Buffer.from(await res.arrayBuffer()));
      items.push({ file, ...item });
    } catch {
      // 한 장이 실패해도 다음 후보로 넘어간다
    }
    await sleep(150);
  }
  manifest[set.id] = { expect: set.expect, items };
  console.log(`${set.id}: ${items.length}장`);
  await writeFile(join(ROOT, 'manifest.json'), JSON.stringify(manifest, null, 1));
  // 두 API 모두 익명 요청 빈도 제한이 있어 검색 사이를 띄운다
  await sleep(1100);
}
