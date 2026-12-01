export interface RoomCryptoContext {
  topicId: string;
  encrypted: boolean;
  seal: (payload: unknown) => Promise<string>;
  open: <T = unknown>(raw: string) => Promise<T | null>;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function fallbackHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  let h3 = 0x85ebca6b;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b);
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35);
  }
  return [h1, h2, h3]
    .map((n) => (n >>> 0).toString(16).padStart(8, '0'))
    .join('');
}

export async function deriveRoomContext(
  roomCode: string,
  roomPin: string,
): Promise<RoomCryptoContext> {
  const cleanRoom = roomCode.trim().toUpperCase() || '4829';
  const cleanPin = roomPin.trim();
  const seed = `cribwatch:v1:${cleanRoom}:${cleanPin}`;

  const subtle = typeof window !== 'undefined' ? window.crypto?.subtle : undefined;
  if (!subtle) {
    return {
      topicId: fallbackHashHex(seed),
      encrypted: false,
      seal: async (payload: unknown) => JSON.stringify({ v: 0, p: payload }),
      open: async <T = unknown>(raw: string): Promise<T | null> => {
        try {
          const parsed = JSON.parse(raw) as { v?: number; p?: T };
          if (parsed && parsed.v === 0 && 'p' in parsed) {
            return parsed.p ?? null;
          }
          return null;
        } catch {
          return null;
        }
      },
    };
  }

  const enc = new TextEncoder();
  const digest = await subtle.digest('SHA-256', enc.encode(seed));
  const hashBytes = new Uint8Array(digest);
  const topicId = Array.from(hashBytes.slice(0, 12))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const keyMaterial = await subtle.digest(
    'SHA-256',
    enc.encode(`cribwatch-aes-key:v1:${cleanRoom}:${cleanPin}`),
  );
  const aesKey = await subtle.importKey(
    'raw',
    keyMaterial,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );

  return {
    topicId,
    encrypted: true,
    seal: async (payload: unknown) => {
      const iv = window.crypto.getRandomValues(new Uint8Array(12));
      const plaintext = enc.encode(JSON.stringify(payload));
      const cipherBuf = await subtle.encrypt(
        { name: 'AES-GCM', iv },
        aesKey,
        plaintext,
      );
      return JSON.stringify({
        v: 1,
        iv: bytesToBase64(iv),
        d: bytesToBase64(new Uint8Array(cipherBuf)),
      });
    },
    open: async <T = unknown>(raw: string): Promise<T | null> => {
      try {
        const parsed = JSON.parse(raw) as { v?: number; iv?: string; d?: string; p?: T };
        if (parsed.v === 0 && 'p' in parsed) {
          return parsed.p ?? null;
        }
        if (parsed.v !== 1 || !parsed.iv || !parsed.d) {
          return null;
        }
        const iv = base64ToBytes(parsed.iv);
        const cipherBytes = base64ToBytes(parsed.d);
        const plainBuf = await subtle.decrypt(
          { name: 'AES-GCM', iv: iv.buffer as ArrayBuffer },
          aesKey,
          cipherBytes.buffer as ArrayBuffer,
        );
        const json = new TextDecoder().decode(plainBuf);
        return JSON.parse(json) as T;
      } catch {
        return null;
      }
    },
  };
}
