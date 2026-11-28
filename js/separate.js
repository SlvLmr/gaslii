// Séparation des pistes (voix / basse / batterie / autres) avec Demucs (Meta, licence MIT),
// exécuté dans le navigateur via ONNX Runtime Web (WebGPU si disponible, sinon WebAssembly).
// Le modèle (~180 Mo) est téléchargé une seule fois puis gardé dans le cache du navigateur.

const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/ort.webgpu.min.mjs';
const ORT_DIR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const DEMUCS = 'https://cdn.jsdelivr.net/npm/demucs-web@1.0.2/src/index.js';
const MODEL_URL = 'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx';
const CACHE = 'gaslii-models-v1';

let processorPromise = null;

async function fetchModel(onProgress) {
  // 1) cache du navigateur
  try {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(MODEL_URL);
    if (hit) { onProgress?.(1, 'Modèle déjà en cache'); return hit.arrayBuffer(); }
  } catch { /* Cache API indisponible */ }
  // 2) téléchargement avec progression
  const res = await fetch(MODEL_URL);
  if (!res.ok) throw new Error(`Téléchargement du modèle impossible (HTTP ${res.status})`);
  const total = +res.headers.get('Content-Length') || 180e6;
  const reader = res.body.getReader();
  const chunks = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress?.(got / total, `Téléchargement du modèle de séparation… ${Math.round(got / 1e6)} / ${Math.round(total / 1e6)} Mo (une seule fois)`);
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const c of chunks) { buf.set(c, o); o += c.length; }
  try {
    const cache = await caches.open(CACHE);
    await cache.put(MODEL_URL, new Response(buf.slice().buffer, { headers: { 'Content-Type': 'application/octet-stream' } }));
  } catch { /* quota dépassé : tant pis, on retéléchargera */ }
  return buf.buffer;
}

async function getProcessor(onProgress) {
  processorPromise ||= (async () => {
    const [ort, dm] = await Promise.all([import(ORT), import(DEMUCS)]);
    ort.env.wasm.wasmPaths = ORT_DIR;
    ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, navigator.hardwareConcurrency || 4) : 1;
    const model = await fetchModel(onProgress);
    onProgress?.(1, 'Initialisation du modèle…');
    const p = new dm.DemucsProcessor({ ort });
    let gpu = false;
    if (navigator.gpu) {
      try { await p.loadModel(model); gpu = true; } catch { gpu = false; }
    }
    if (!gpu) {
      p.sessionOptions = { executionProviders: ['wasm'] };
      await p.loadModel(model);
    }
    p.gpu = gpu;
    return p;
  })();
  try { return await processorPromise; } catch (e) { processorPromise = null; throw e; }
}

export const separationBackend = () => (navigator.gpu ? 'WebGPU' : 'WebAssembly');

// left/right : Float32Array à 44,1 kHz. Renvoie des pistes mono.
export async function separateStems(left, right, onProgress) {
  const p = await getProcessor((f, label) => onProgress?.(f * 0.4, label));
  const t0 = performance.now();
  p.onProgress = (i) => {
    const done = Math.min(1, i.currentSegment / i.totalSegments);
    const el = (performance.now() - t0) / 1000;
    const eta = done > 0.05 ? Math.max(0, Math.round(el / done - el)) : null;
    onProgress?.(0.4 + done * 0.6, `Séparation de la voix et des instruments… ${Math.round(done * 100)} %${eta != null ? ` · encore ~${eta > 90 ? `${Math.round(eta / 60)} min` : `${eta} s`}` : ''}`);
  };
  const r = await p.separate(left, right);
  const mono = (s) => { const o = new Float32Array(s.left.length); for (let i = 0; i < o.length; i++) o[i] = (s.left[i] + s.right[i]) * 0.5; return o; };
  return { vocals: mono(r.vocals), bass: mono(r.bass), drums: mono(r.drums), other: mono(r.other), gpu: p.gpu };
}
