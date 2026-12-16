export type EncryptedKeystore = {
  version: 1;
  cipher: "AES-256-GCM";
  kdf: "PBKDF2";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
};

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex: string): Uint8Array {
  return Uint8Array.from(hex.match(/.{1,2}/g)?.map((pair) => parseInt(pair, 16)) ?? []);
}

async function deriveKey(passcode: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passcode),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: 310_000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptKeystore(passcode: string, plaintext: unknown): Promise<EncryptedKeystore> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passcode, salt);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    new TextEncoder().encode(JSON.stringify(plaintext)),
  );
  return {
    version: 1,
    cipher: "AES-256-GCM",
    kdf: "PBKDF2",
    iterations: 310_000,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ciphertext: bytesToHex(new Uint8Array(encrypted)),
  };
}

export async function decryptKeystore(passcode: string, keystore: EncryptedKeystore): Promise<unknown> {
  const key = await deriveKey(passcode, hexToBytes(keystore.salt));
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: hexToBytes(keystore.iv) as BufferSource },
    key,
    hexToBytes(keystore.ciphertext) as BufferSource,
  );
  return JSON.parse(new TextDecoder().decode(decrypted));
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("ult-wallet", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("keystores");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalKeystore(keystore: EncryptedKeystore): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("keystores", "readwrite");
    tx.objectStore("keystores").put(keystore, "current");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function loadLocalKeystore(): Promise<EncryptedKeystore | null> {
  const db = await openDb();
  const result = await new Promise<EncryptedKeystore | undefined>((resolve, reject) => {
    const tx = db.transaction("keystores", "readonly");
    const request = tx.objectStore("keystores").get("current");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result ?? null;
}
