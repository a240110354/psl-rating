import { scoreFace } from '../lib/psl-scoring.ts';

const reply = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const dimension = n => Number.isInteger(n) && n >= 2 && n <= 1600;
const normalized = n => Number.isFinite(n) && n >= 0 && n <= 1;

export async function handleScore(request) {
  if (request.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  if (request.headers.get('content-type')?.split(';')[0] !== 'application/json') return reply({ error: 'json_required' }, 415);
  const invalid = () => reply({ error: 'invalid_landmarks' }, 400);
  if (!request.body) return invalid();
  let input;
  try {
    const reader = request.body.getReader();
    const buffer = new Uint8Array(65536);
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (size + value.length > buffer.length) {
        await reader.cancel();
        return reply({ error: 'too_large' }, 413);
      }
      buffer.set(value, size);
      size += value.length;
    }
    input = JSON.parse(new TextDecoder().decode(buffer.subarray(0, size)));
  } catch { return invalid(); }
  const { width, height, landmarks } = input ?? {};
  if (!dimension(width) || !dimension(height) || Object.keys(input).length !== 3 ||
      !Array.isArray(landmarks) || landmarks.length !== 478 ||
      !landmarks.every(p => normalized(p?.x) && normalized(p?.y) && Object.keys(p).length === 2)) return invalid();
  if (landmarks[234].x === landmarks[454].x || landmarks[10].y === landmarks[152].y) return invalid();
  return reply(scoreFace(landmarks, width, height));
}
