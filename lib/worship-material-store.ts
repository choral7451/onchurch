// 예배 PPT 자료와 만든 PPT 를 이 브라우저(IndexedDB)에만 보관한다. 서버로 보내지 않는다.
// 한 브라우저에서 여러 교회를 관리해도 섞이지 않도록 교회마다 DB 를 나눈다.

const STORE = "files";

const materialsDb = (churchKey: string) => `onchurch-worship-materials:${churchKey}`;
const historyDb = (churchKey: string) => `onchurch-worship-history:${churchKey}`;

function open(dbName: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(dbName: string, mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open(dbName);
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
  return ((await run<File[][]>(materialsDb(churchKey), "readonly", (s) => s.getAll())) ?? []).flat();
}

/** 같은 자료(예: 찬송 21장)를 다시 올리면 새 파일로 바꾼다. */
export async function saveMaterialFiles(churchKey: string, groups: Map<string, File[]>): Promise<void> {
  await run(materialsDb(churchKey), "readwrite", (s) => { groups.forEach((files, key) => s.put(files, key)); });
}

export async function clearMaterialFiles(churchKey: string): Promise<void> {
  await run(materialsDb(churchKey), "readwrite", (s) => { s.clear(); });
}

/** 만든 PPT. 다시 만들지 않고 그때 만든 파일을 그대로 보관한다. */
export type WorshipPptHistory = {
  // 만든 시각(ms). 저장 키로도 쓴다.
  id: number;
  fileName: string;
  templateName: string;
  slides: number;
  file: Blob;
};

// 악보가 든 PPT 는 용량이 커서 최근 것만 남긴다.
export const MAX_HISTORY = 20;

/** 최근에 만든 순서 */
export async function loadPptHistory(churchKey: string): Promise<WorshipPptHistory[]> {
  return ((await run<WorshipPptHistory[]>(historyDb(churchKey), "readonly", (s) => s.getAll())) ?? []).reverse();
}

export async function savePptHistory(churchKey: string, entry: Omit<WorshipPptHistory, "id">): Promise<void> {
  const id = Date.now();
  await run(historyDb(churchKey), "readwrite", (s) => {
    s.put({ ...entry, id }, id);
    const keys = s.getAllKeys();
    keys.onsuccess = () => keys.result.slice(0, -MAX_HISTORY).forEach((key) => s.delete(key));
  });
}

export async function deletePptHistory(churchKey: string, id: number): Promise<void> {
  await run(historyDb(churchKey), "readwrite", (s) => { s.delete(id); });
}
