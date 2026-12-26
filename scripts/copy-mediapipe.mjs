#!/usr/bin/env node
// Places the face-landmarker's runtime files into dist/ after `next build`.
// They never enter the source tree: the wasm is far over the 5 MB per-file
// source limit, and the model is a runtime asset with a pinned upstream.
//
//   wasm : copied from node_modules/@mediapipe/tasks-vision (version pinned in
//          package.json, so the bytes are reproducible without a download)
//   model: downloaded once per machine into .cache/, verified against the
//          pinned sha256, then copied into dist/mediapipe/models/
//
// The page loads them from /mediapipe/wasm and /mediapipe/models.

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const wasmDir = join(dist, "mediapipe", "wasm");
const modelDir = join(dist, "mediapipe", "models");
const cacheDir = join(root, ".cache", "model");

const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const MODEL_SHA256 = "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff";
const MODEL_BYTES = 3758596;

function copyWasm() {
  const pkgWasm = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
  if (!existsSync(pkgWasm)) {
    throw new Error("@mediapipe/tasks-vision is not installed — run npm ci");
  }
  mkdirSync(wasmDir, { recursive: true });
  for (const name of ["vision_wasm_internal.js", "vision_wasm_internal.wasm"]) {
    const from = join(pkgWasm, name);
    const to = join(wasmDir, name);
    copyFileSync(from, to);
    const stat = readFileSync(to);
    console.log(`mediapipe: ${name} ${(stat.length / 1e6).toFixed(1)} MB -> /mediapipe/wasm/${name}`);
  }
}

async function placeModel() {
  mkdirSync(modelDir, { recursive: true });
  mkdirSync(cacheDir, { recursive: true });
  const cached = join(cacheDir, "face_landmarker.task");
  const to = join(modelDir, "face_landmarker.task");

  const verify = (bytes) => {
    const sha = createHash("sha256").update(bytes).digest("hex");
    if (sha !== MODEL_SHA256) {
      throw new Error(`face_landmarker.task sha256 ${sha} does not match the pinned ${MODEL_SHA256}`);
    }
    return bytes;
  };

  let bytes;
  if (existsSync(cached)) {
    bytes = verify(readFileSync(cached));
    console.log("mediapipe: model verified from .cache/model/face_landmarker.task");
  } else {
    const res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error(`model download failed: ${res.status} ${res.statusText}`);
    bytes = verify(Buffer.from(await res.arrayBuffer()));
    writeFileSync(cached, bytes);
    console.log("mediapipe: model downloaded and sha256-verified");
  }
  copyFileSync(cached, to);
  console.log(`mediapipe: model ${(bytes.length / 1e6).toFixed(1)} MB -> /mediapipe/models/face_landmarker.task`);
}

await copyWasm();
await placeModel();
console.log(`mediapipe: expected model size ${MODEL_BYTES} bytes`);
