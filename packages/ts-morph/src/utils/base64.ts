let textDecoder: InstanceType<typeof TextDecoder> | undefined;
let textEncoder: InstanceType<typeof TextEncoder> | undefined;

export function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++)
    bytes[i] = binary.charCodeAt(i);
  return (textDecoder ??= new TextDecoder()).decode(bytes);
}

export function encodeBase64Utf8(text: string): string {
  const bytes = (textEncoder ??= new TextEncoder()).encode(text);
  let binary = "";
  // chunk to avoid exceeding function argument limits on large inputs
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize)
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  return btoa(binary);
}
