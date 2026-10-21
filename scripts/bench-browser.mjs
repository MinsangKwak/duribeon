'use strict';
// 빌드한 앱을 헤드리스 Chromium으로 열어 기술 검증 화면의 모델 불러오기 · 판별 시간을 잰다
// 사용: npm run build && node scripts/bench-browser.mjs
// CHROMIUM 환경 변수로 브라우저 경로를 바꿀 수 있다
// 외부 접속은 브라우저만 하므로 Node 프록시 설정(NODE_USE_ENV_PROXY)은 켜지 않는다
import { spawn } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = new URL('../eval-data/', import.meta.url).pathname;
const PORT = 4173;
const manifest = JSON.parse(await readFile(join(ROOT, 'manifest.json'), 'utf8'));
// 범주마다 첫 사진 한 장씩, 범주 밖 세트는 빼고 고른다
const samples = Object.entries(manifest)
  .filter(([id]) => !id.startsWith('x_'))
  .map(([id, { items }]) => ({ id, path: join(ROOT, id, items[0].file) }));

// npx를 거치면 npx만 종료되고 실제 서버가 남아 포트를 붙잡으므로 vite를 직접 실행한다
const vite = new URL('../node_modules/vite/bin/vite.js', import.meta.url).pathname;
const server = spawn(process.execPath, [vite, 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const stop = () => server.kill('SIGTERM');
try {
  for (let i = 0; i < 50; i++) {
    // 로컬 서버 확인은 프록시를 거치면 멈출 수 있어 짧은 시간 제한을 둔다
    if (server.exitCode !== null) throw new Error(`미리보기 서버가 시작하지 못했습니다(포트 ${PORT} 사용 중일 수 있음)`);
    const ok = await fetch(`http://127.0.0.1:${PORT}/`, { signal: AbortSignal.timeout(1000) }).then((r) => r.ok).catch(() => false);
    if (ok) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } : undefined;
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium', proxy });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

  const loadOnce = async (first) => {
    const t0 = Date.now();
    // 같은 주소로 goto하면 해시만 같은 문서 안 이동으로 끝날 수 있어, 다시 방문은 reload로 잰다
    if (first) await page.goto(`http://127.0.0.1:${PORT}/#/lab`);
    else await page.reload();
    const ready = page.getByTestId('model-ready');
    await ready.waitFor({ timeout: 300_000 });
    return {
      wallMs: Date.now() - t0,
      loadMs: Number(await ready.getAttribute('data-load-ms')),
      backend: await ready.getAttribute('data-backend'),
      dtype: await ready.getAttribute('data-dtype'),
    };
  };

  // 첫 방문(모델 내려받기 포함)과 다시 방문(브라우저 캐시 사용)을 나눠 잰다
  const cold = await loadOnce(true);
  console.log('첫 방문', cold);
  const warm = await loadOnce(false);
  console.log('다시 방문', warm);

  const runs = [];
  let sent = 0;
  for (const s of samples) {
    sent += 1;
    await page.getByTestId('file').setInputFiles(s.path);
    // 화면이 결과마다 올리는 순번(data-seq)으로 새 결과를 기다린다
    await page.waitForFunction(
      (n) => Number(document.querySelector('[data-seq]')?.getAttribute('data-seq') ?? 0) >= n,
      sent,
      { timeout: 60_000 },
    );
    const fail = await page.getByTestId('classify-error').count();
    if (fail) {
      errors.push(`${s.id}: ${await page.getByTestId('classify-error').textContent()}`);
      continue;
    }
    const a = page.getByTestId('answer');
    process.stdout.write('.');
    runs.push({ expect: s.id, top: await a.getAttribute('data-top'), kind: await a.getAttribute('data-kind'), ms: Number(await a.getAttribute('data-ms')) });
  }
  await page.screenshot({ path: new URL('../docs/lab-screen.png', import.meta.url).pathname, fullPage: true });
  await browser.close();

  const times = runs.map((r) => r.ms).sort((a, b) => a - b);
  const median = times[Math.floor(times.length / 2)];
  const top1 = Math.round((runs.filter((r) => r.top === r.expect).length / runs.length) * 1000) / 10;
  const out = { date: new Date().toISOString().slice(0, 10), browser: 'headless chromium (CPU)', cold, warm, n: runs.length, medianMs: median, top1, errors, runs };
  await writeFile(new URL('../docs/lab-browser.json', import.meta.url), JSON.stringify(out, null, 1));
  console.log(JSON.stringify({ cold, warm, n: runs.length, medianMs: median, top1, errors }, null, 1));
} finally {
  stop();
}
