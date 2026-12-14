// Lightweight IndexedDB media & thumbnail cache for SAYAN NEXUS Document Vault.
// Ensures uploaded photos display crisp thumbnails immediately on the card front
// and persist across page reloads on mobile & desktop even on the free Firebase Spark plan
// without requiring paid storage or Cloudinary configuration.

const DB_NAME = 'sayan_nexus_vault_media_v1';
const STORE_NAME = 'media';
const DB_VERSION = 1;

export interface StoredVaultMedia {
  docId: string;
  groupId: string;
  thumbnailDataUrl: string;
  blob?: Blob;
  mimeType: string;
  fileName: string;
  updatedAt: number;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'docId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Failed to open vault media store'));
  });
}

export async function saveVaultMediaLocally(item: StoredVaultMedia): Promise<void> {
  try {
    const db = await openVaultDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Non-blocking fallback when private browsing restricts IndexedDB
  }
}

export async function loadAllVaultMediaLocally(): Promise<Record<string, StoredVaultMedia>> {
  try {
    const db = await openVaultDb();
    const rows = await new Promise<StoredVaultMedia[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredVaultMedia[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    const map: Record<string, StoredVaultMedia> = {};
    for (const row of rows) {
      map[row.docId] = row;
    }
    return map;
  } catch {
    return {};
  }
}

/**
 * Generates a sharp, lightweight thumbnail data URL for any image file
 * so photos render immediately on card fronts before clicking.
 */
export async function createImageThumbnailDataUrl(
  file: File,
  maxDimension = 640,
  quality = 0.8
): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      return await readFileAsDataUrl(file);
    }

    const scale = Math.min(1, maxDimension / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return await readFileAsDataUrl(file);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webp = canvas.toDataURL('image/webp', quality);
    if (webp.startsWith('data:image/webp')) {
      return webp;
    }
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return await readFileAsDataUrl(file);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Generates a crisp cross-device image Data URL strictly bounded below maxChars
 * so photos sync automatically across all phones and devices via Cloud Firestore
 * even when external Cloudinary credentials are unavailable.
 */
export async function createBoundedCloudImageDataUrl(
  blob: Blob,
  maxDimension = 1280,
  maxChars = 350000
): Promise<string> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return '';

    const attempts: Array<{ dim: number; quality: number }> = [
      { dim: maxDimension, quality: 0.82 },
      { dim: Math.min(maxDimension, 1024), quality: 0.72 },
      { dim: Math.min(maxDimension, 840), quality: 0.62 },
      { dim: Math.min(maxDimension, 640), quality: 0.54 },
      { dim: Math.min(maxDimension, 480), quality: 0.45 },
    ];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    for (const step of attempts) {
      const scale = Math.min(1, step.dim / Math.max(natW, natH));
      const targetW = Math.max(1, Math.round(natW * scale));
      const targetH = Math.max(1, Math.round(natH * scale));
      canvas.width = targetW;
      canvas.height = targetH;
      ctx.clearRect(0, 0, targetW, targetH);
      ctx.drawImage(img, 0, 0, targetW, targetH);

      const webp = canvas.toDataURL('image/webp', step.quality);
      if (webp.startsWith('data:image/webp;base64,') && webp.length <= maxChars) {
        return webp;
      }
      const jpeg = canvas.toDataURL('image/jpeg', step.quality);
      if (jpeg.startsWith('data:image/jpeg;base64,') && jpeg.length <= maxChars) {
        return jpeg;
      }
    }

    return '';
  } catch {
    return '';
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(file);
  });
}
