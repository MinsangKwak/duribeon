import { useEffect, useRef, useState } from 'react';
import { Partner } from '../Partner';
import { koName, loadClassifier, type Classifier, type Result } from './classifier';
import { ms, pct, sec } from './format';

type Load = { state: 'loading'; ratio: number } | { state: 'ready'; c: Classifier } | { state: 'error'; message: string };

const HINT: Record<string, string> = {
  o_animal: '동물',
  o_vehicle: '탈것',
  o_food: '음식',
  o_building: '건물',
  o_indoor: '실내',
  o_screen: '화면이나 글자',
};

export function Lab() {
  const [load, setLoad] = useState<Load>({ state: 'loading', ratio: 0 });
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // 결과마다 순번을 올린다. 같은 판별 시간이 두 번 나와도 새 결과임을 알 수 있다
  const [seq, setSeq] = useState(0);
  const [camera, setCamera] = useState<'off' | 'on' | 'denied'>('off');
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    let alive = true;
    loadClassifier((ratio) => alive && setLoad({ state: 'loading', ratio }))
      .then((c) => alive && setLoad({ state: 'ready', c }))
      .catch((e: unknown) => alive && setLoad({ state: 'error', message: e instanceof Error ? e.message : '알 수 없는 오류' }));
    return () => {
      alive = false;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const startCamera = async () => {
    try {
      // 뒤쪽 카메라를 먼저 고르되, 없는 기기(PC)는 기본 카메라를 쓴다
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCamera('on');
    } catch {
      setCamera('denied');
    }
  };

  const run = async (source: HTMLCanvasElement | Blob) => {
    if (load.state !== 'ready') return;
    setBusy(true);
    setFailed(null);
    try {
      setResult(await load.c.classify(source));
    } catch (e) {
      setResult(null);
      setFailed(e instanceof Error ? e.message : '알 수 없는 오류');
    } finally {
      setSeq((n) => n + 1);
      setBusy(false);
    }
  };

  const snap = () => {
    const v = videoRef.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')?.drawImage(v, 0, 0);
    void run(canvas);
  };

  const ready = load.state === 'ready';

  return (
    <main className="page">
      <header className="lab-head">
        <a className="back" href="#/">← 처음으로</a>
        <h1 className="lab-title">기술 검증 · 카메라 판별</h1>
        <p className="lead">꽃 · 나무 · 거리의 사물 50가지를 찍으면 번이가 무엇인지 맞혀 봐요. 사진은 이 기기 안에서만 판별하고 어디로도 보내지 않아요.</p>
      </header>

      <section className="panel" aria-live="polite" data-testid="model-status" data-state={load.state}>
        {load.state === 'loading' && (
          <>
            <p className="status">판별 모델을 받는 중이에요 · {pct(load.ratio)}</p>
            <progress className="bar" max={1} value={load.ratio} />
            <p className="sub">처음 한 번만 약 22MB를 받아요. 다음부터는 저장된 모델을 써요.</p>
          </>
        )}
        {load.state === 'ready' && (
          <p className="status" data-testid="model-ready" data-backend={load.c.backend} data-dtype={load.c.dtype} data-load-ms={Math.round(load.c.loadMs)}>
            준비됐어요 · {load.c.backend === 'webgpu' ? 'GPU' : 'CPU'} · {load.c.dtype} · {sec(load.c.loadMs)} 걸렸어요
          </p>
        )}
        {load.state === 'error' && <p className="status danger">모델을 불러오지 못했어요. 새로고침해 주세요. ({load.message})</p>}
      </section>

      <section className="panel">
        <video ref={videoRef} className={camera === 'on' ? 'video' : 'video hidden'} playsInline muted />
        {camera === 'denied' && <p className="sub">카메라를 쓸 수 없어요. 아래에서 사진을 골라 주세요.</p>}
        <div className="row">
          {camera === 'on' ? (
            <button className="btn primary" onClick={snap} disabled={!ready || busy}>
              {busy ? '보는 중…' : '찍기'}
            </button>
          ) : (
            <button className="btn primary" onClick={startCamera} disabled={!ready}>
              카메라 켜기
            </button>
          )}
          <label className={ready ? 'btn' : 'btn disabled'}>
            사진 고르기
            <input
              type="file"
              accept="image/*"
              className="hidden"
              data-testid="file"
              disabled={!ready || busy}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void run(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>
      </section>

      {failed && (
        <p className="panel status danger" data-testid="classify-error" data-seq={seq}>
          판별하지 못했어요. 다른 사진으로 해 볼까요? ({failed})
        </p>
      )}
      {result && <Answer result={result} seq={seq} />}
    </main>
  );
}

function Answer({ result, seq }: { result: Result; seq: number }) {
  const { verdict: v } = result;
  let say: string;
  let look: 'left' | 'right' = 'right';
  if (v.kind === 'person') {
    say = '사람이 찍힌 사진은 발견으로 받지 않아요.';
    look = 'left';
  } else if (v.kind === 'unknown') {
    const hint = v.hint ? HINT[v.hint] : undefined;
    say = hint ? `${hint} 같아요. 아직 두리번 노트에 없는 발견이에요.` : '잘 모르겠어요. 조금 더 가까이 찍어 볼까요?';
    look = 'left';
  } else {
    const first = v.candidates[0];
    say = v.confident && first ? `${koName(first.id)} 맞죠?` : '이 중에 뭐예요?';
  }

  return (
    <section className="panel answer" data-testid="answer" data-kind={v.kind} data-top={result.ranked[0]?.id ?? ''} data-ms={Math.round(result.ms)} data-seq={seq}>
      <div className="say">
        <Partner size={72} look={look} />
        <p className="bubble">{say}</p>
      </div>
      {v.kind === 'guess' && (
        <div className="row">
          {v.candidates.map((c, i) => (
            <span key={c.id} className={i === 0 && v.confident ? 'chip strong' : 'chip'}>
              {koName(c.id)} <small>{pct(c.p)}</small>
            </span>
          ))}
        </div>
      )}
      <details className="debug">
        <summary>판별 기록 · {ms(result.ms)}</summary>
        <ol>
          {result.ranked.slice(0, 5).map((s) => (
            <li key={s.id}>
              {koName(s.id)} · {pct(s.p)}
            </li>
          ))}
        </ol>
      </details>
    </section>
  );
}
