// 예배 PPT 자료 파일을 이 브라우저(IndexedDB)에만 보관한다. 서버로 보내지 않는다.
// 한 브라우저에서 여러 교회를 관리해도 섞이지 않도록 교회마다 DB 를 나눈다.

const STORE = "files";

function open(churchKey: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(`onchurch-worship-materials:${churchKey}`, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(churchKey: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open(churchKey);
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req ? req.result : undefined);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function loadMaterialFiles(churchKey: string): Promise<File[]> {
  return ((await run<File[][]>(churchKey, "readonly", (s) => s.getAll())) ?? []).flat();
}

/** 같은 자료(예: 찬송 21장)를 다시 올리면 새 파일로 바꾼다. */
export async function saveMaterialFiles(churchKey: string, groups: Map<string, File[]>): Promise<void> {
  await run(churchKey, "readwrite", (s) => { groups.forEach((files, key) => s.put(files, key)); });
}

export async function clearMaterialFiles(churchKey: string): Promise<void> {
  await run(churchKey, "readwrite", (s) => { s.clear(); });
}
