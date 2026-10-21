import { AutoProcessor, CLIPVisionModelWithProjection, RawImage, env } from '@huggingface/transformers';
import cats from './categories.json';
import { decide, rank, type Label, type Scored, type Verdict } from './rank';

export const MODEL_ID = 'Xenova/mobileclip_s0';
// 브라우저는 이미지 모델만 받는다. 범주 문장 임베딩은 scripts/embed-labels.mjs가 미리 만든다
const LABELS_URL = `${import.meta.env.BASE_URL}labels/mobileclip_s0.json`;

env.allowLocalModels = false;

export type Backend = 'webgpu' | 'wasm';
export type Dtype = 'fp16' | 'fp32';
export type Result = { verdict: Verdict; ranked: Scored[]; ms: number };
export type Classifier = {
  backend: Backend;
  dtype: Dtype;
  loadMs: number;
  classify: (source: HTMLCanvasElement | Blob) => Promise<Result>;
};

const names = new Map<string, string>(
  [...cats.categories, ...cats.reject, ...cats.other].map((c) => [c.id, c.ko]),
);
export const koName = (id: string) => names.get(id) ?? '—';

type GpuNavigator = Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };

async function pickBackend(): Promise<Backend> {
  const gpu = (navigator as GpuNavigator).gpu;
  if (!gpu) return 'wasm';
  try {
    return (await gpu.requestAdapter()) ? 'webgpu' : 'wasm';
  } catch {
    return 'wasm';
  }
}

type Progress = { status: string; file?: string; loaded?: number; total?: number };

export async function loadClassifier(onProgress?: (ratio: number) => void): Promise<Classifier> {
  const t0 = performance.now();
  const backend = await pickBackend();
  // 파일별 받은 양을 모아 전체 진행률 하나로 보여 준다
  const files = new Map<string, { loaded: number; total: number }>();
  const progress_callback = (e: Progress) => {
    if (e.status !== 'progress' || !e.file || !e.total) return;
    files.set(e.file, { loaded: e.loaded ?? 0, total: e.total });
    let loaded = 0;
    let total = 0;
    for (const f of files.values()) {
      loaded += f.loaded;
      total += f.total;
    }
    if (total > 0) onProgress?.(loaded / total);
  };

  const [labels, processor] = await Promise.all([
    fetch(LABELS_URL).then((r) => {
      if (!r.ok) throw new Error(`범주 파일을 받지 못했어요 (${r.status})`);
      return r.json() as Promise<{ labels: Label[] }>;
    }),
    AutoProcessor.from_pretrained(MODEL_ID),
  ]);

  // fp16은 fp32와 정확도가 같고 용량이 절반이다(docs/lab-report.md)
  // 실행 환경이 fp16을 못 돌리면 fp32로 한 번 더 시도한다
  let dtype: Dtype = 'fp16';
  let model: Awaited<ReturnType<typeof CLIPVisionModelWithProjection.from_pretrained>>;
  try {
    model = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { device: backend, dtype, progress_callback });
  } catch {
    dtype = 'fp32';
    model = await CLIPVisionModelWithProjection.from_pretrained(MODEL_ID, { device: backend, dtype, progress_callback });
  }

  const classify = async (source: HTMLCanvasElement | Blob): Promise<Result> => {
    const image = source instanceof Blob ? await RawImage.fromBlob(source) : RawImage.fromCanvas(source);
    const t = performance.now();
    const inputs = await processor(image);
    const { image_embeds } = await model(inputs);
    const vec = (image_embeds.normalize().tolist() as number[][])[0] ?? [];
    const ranked = rank(vec, labels.labels);
    return { verdict: decide(ranked), ranked, ms: performance.now() - t };
  };

  return { backend, dtype, loadMs: performance.now() - t0, classify };
}
