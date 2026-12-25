export type EncryptedKeystore = {
  version: 1;
  cipher: "AES-256-GCM";
  kdf: "PBKDF2";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
};

export type LocalWalletRecord = {
  id: string;
  name: string;
  keystore: EncryptedKeystore;
};

export function getNextLocalWalletName(records: Pick<LocalWalletRecord, "name">[]): string {
  const lastNumber = records.reduce((highest, record) => {
    const match = /^ULT-Main-(\d+)$/i.exec(record.name);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `Ult Wallet ${lastNumber + 1}`;
}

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
    const request = indexedDB.open("ult-wallet", 2);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("keystores")) db.createObjectStore("keystores");
      if (!db.objectStoreNames.contains("walletRecords")) db.createObjectStore("walletRecords");
      if (!db.objectStoreNames.contains("walletState")) db.createObjectStore("walletState");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveLocalKeystore(
  keystore: EncryptedKeystore,
  options?: { walletId?: string; name?: string },
): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("keystores", "readwrite");
    tx.objectStore("keystores").put(keystore, "current");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  if (options?.walletId) {
    const walletId = options.walletId;
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["walletRecords", "walletState"], "readwrite");
      tx.objectStore("walletRecords").put({
        id: walletId,
        name: options.name ?? `Ult wallet ${walletId.slice(0, 6)}`,
        keystore,
      } satisfies LocalWalletRecord, walletId);
      tx.objectStore("walletState").put(walletId, "activeWalletId");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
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

export async function listLocalWallets(): Promise<LocalWalletRecord[]> {
  const db = await openDb();
  const result = await new Promise<LocalWalletRecord[]>((resolve, reject) => {
    const tx = db.transaction("walletRecords", "readonly");
    const request = tx.objectStore("walletRecords").getAll();
    request.onsuccess = () => resolve(request.result as LocalWalletRecord[]);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result;
}

export async function getActiveLocalWalletId(): Promise<string | null> {
  const db = await openDb();
  const result = await new Promise<string | undefined>((resolve, reject) => {
    const tx = db.transaction("walletState", "readonly");
    const request = tx.objectStore("walletState").get("activeWalletId");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return result ?? null;
}

export async function selectLocalWallet(record: LocalWalletRecord): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(["keystores", "walletState"], "readwrite");
    tx.objectStore("keystores").put(record.keystore, "current");
    tx.objectStore("walletState").put(record.id, "activeWalletId");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function renameLocalWallet(walletId: string, name: string): Promise<void> {
  const normalizedName = name.trim();
  if (!normalizedName) throw new Error("Wallet name cannot be empty.");

  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction("walletRecords", "readwrite");
      const store = tx.objectStore("walletRecords");
      const request = store.get(walletId);
      request.onsuccess = () => {
        const record = request.result as LocalWalletRecord | undefined;
        if (!record) {
          tx.abort();
          return;
        }
        store.put({ ...record, name: normalizedName }, walletId);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Could not rename the saved wallet."));
    });
  } finally {
    db.close();
  }
}

export async function deleteLocalWallet(walletId: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(["walletRecords", "walletState", "keystores"], "readwrite");
      const recordsStore = tx.objectStore("walletRecords");
      const stateStore = tx.objectStore("walletState");
      const keystoresStore = tx.objectStore("keystores");
      recordsStore.delete(walletId);

      const activeWalletRequest = stateStore.get("activeWalletId");
      activeWalletRequest.onsuccess = () => {
        if (activeWalletRequest.result !== walletId) return;
        const remainingWalletsRequest = recordsStore.getAll();
        remainingWalletsRequest.onsuccess = () => {
          const nextWallet = (remainingWalletsRequest.result as LocalWalletRecord[])[0];
          if (nextWallet) {
            stateStore.put(nextWallet.id, "activeWalletId");
            keystoresStore.put(nextWallet.keystore, "current");
          } else {
            stateStore.delete("activeWalletId");
            keystoresStore.delete("current");
          }
        };
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Could not delete the saved wallet."));
    });
  } finally {
    db.close();
  }
}
