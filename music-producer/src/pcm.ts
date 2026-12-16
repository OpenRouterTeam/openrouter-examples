export const REALTIME_SAMPLE_RATE = 24000;
export function float32ToPcm16(input: Float32Array): Uint8Array {
  const out = new Uint8Array(input.length * 2);
  const view = new DataView(out.buffer);
  input.forEach((v, i) =>
    view.setInt16(
      i * 2,
      Math.round(Math.min(1, Math.max(-1, v)) * 32767),
      true,
    ),
  );
  return out;
}
export function pcm16ToFloat32(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  return Float32Array.from(
    { length: Math.floor(bytes.length / 2) },
    (_, i) => view.getInt16(2 * i, true) / 32768,
  );
}
export function base64ToBytes(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
}
export function bytesToBase64(input: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < input.length; offset += 8192)
    binary += String.fromCharCode(...input.subarray(offset, offset + 8192));
  return btoa(binary);
}
