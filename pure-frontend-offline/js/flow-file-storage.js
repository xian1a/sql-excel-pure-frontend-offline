(function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  const ENTRY_FILE_NAME = "workspace.entry.json";
  const HANDLE_DB_NAME = "xuexue_fs_handles";
  const HANDLE_STORE = "handles";
  const DIR_HANDLE_KEY = "workspace_dir_handle";

  let cachedDirHandle = undefined;

  function normalizeSnapshot(snapshot) {
    const flows = Array.isArray(snapshot?.flows) ? snapshot.flows : [];
    const tablesByFlow = snapshot?.tablesByFlow && typeof snapshot.tablesByFlow === "object" ? snapshot.tablesByFlow : {};
    const flowFileRelations =
      snapshot?.flowFileRelations && typeof snapshot.flowFileRelations === "object" ? snapshot.flowFileRelations : {};
    const selectedFlowId = String(snapshot?.selectedFlowId || "");

    return {
      version: 1,
      updatedAt: snapshot?.updatedAt || new Date().toISOString(),
      selectedFlowId,
      flows: flows
        .map((flow) => ({
          id: String(flow?.id || ""),
          name: String(flow?.name || "未命名流程.sqlflow"),
          sql: String(flow?.sql || ""),
          updatedAt: String(flow?.updatedAt || new Date().toISOString()),
        }))
        .filter((flow) => !!flow.id),
      tablesByFlow,
      flowFileRelations,
    };
  }

  function hasUsableSnapshot(snapshot) {
    return !!(snapshot && Array.isArray(snapshot.flows) && snapshot.flows.length);
  }

  function openHandleDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(HANDLE_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(HANDLE_STORE)) {
          db.createObjectStore(HANDLE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("open indexeddb failed"));
    });
  }

  async function idbGet(key) {
    const db = await openHandleDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readonly");
      const req = tx.objectStore(HANDLE_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error("idb get failed"));
    });
  }

  async function idbSet(key, value) {
    const db = await openHandleDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLE_STORE, "readwrite");
      const req = tx.objectStore(HANDLE_STORE).put(value, key);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error || new Error("idb set failed"));
    });
  }

  async function getStoredDirHandle() {
    if (cachedDirHandle !== undefined) return cachedDirHandle;
    try {
      cachedDirHandle = await idbGet(DIR_HANDLE_KEY);
      return cachedDirHandle;
    } catch (_error) {
      cachedDirHandle = null;
      return null;
    }
  }

  async function setStoredDirHandle(handle) {
    cachedDirHandle = handle || null;
    try {
      if (handle) {
        await idbSet(DIR_HANDLE_KEY, handle);
      }
    } catch (_error) {
      // ignore persist handle errors
    }
  }

  async function ensureHandlePermission(handle, mode = "readwrite") {
    if (!handle) return false;
    if (typeof handle.queryPermission === "function") {
      const queried = await handle.queryPermission({ mode });
      if (queried === "granted") return true;
    }
    if (typeof handle.requestPermission === "function") {
      const requested = await handle.requestPermission({ mode });
      return requested === "granted";
    }
    return true;
  }

  async function pickWorkspaceDirectory() {
    if (typeof window.showDirectoryPicker !== "function") return null;
    try {
      const handle = await window.showDirectoryPicker({ mode: "readwrite" });
      if (handle) {
        await setStoredDirHandle(handle);
      }
      return handle || null;
    } catch (_error) {
      return null;
    }
  }

  async function resolveDirectoryHandle(forcePick = false) {
    let handle = null;

    if (forcePick) {
      handle = await pickWorkspaceDirectory();
      if (handle) {
        const ok = await ensureHandlePermission(handle, "readwrite");
        if (ok) {
          await setStoredDirHandle(handle);
          return handle;
        }
      }
    }

    handle = await getStoredDirHandle();
    if (handle) {
      const ok = await ensureHandlePermission(handle, "readwrite");
      if (ok) return handle;
    }

    if (!forcePick) {
      handle = await pickWorkspaceDirectory();
      if (!handle) return null;
      const ok = await ensureHandlePermission(handle, "readwrite");
      if (!ok) return null;
      await setStoredDirHandle(handle);
      return handle;
    }

    return null;
  }

  async function readByDirectory(forcePick = false) {
    const dirHandle = await resolveDirectoryHandle(forcePick);
    if (!dirHandle) return null;

    try {
      const fileHandle = await dirHandle.getFileHandle(ENTRY_FILE_NAME, { create: false });
      const file = await fileHandle.getFile();
      const text = await file.text();
      const parsed = normalizeSnapshot(JSON.parse(text || "{}"));
      if (!hasUsableSnapshot(parsed)) return null;
      return {
        snapshot: parsed,
        mode: "directory",
        path: `${dirHandle.name}/${ENTRY_FILE_NAME}`,
        dirName: dirHandle.name,
      };
    } catch (_error) {
      return {
        snapshot: null,
        mode: "directory",
        path: `${dirHandle.name}/${ENTRY_FILE_NAME}`,
        dirName: dirHandle.name,
      };
    }
  }

  async function writeToDirectory(snapshot, forcePick = false) {
    const dirHandle = await resolveDirectoryHandle(forcePick);
    if (!dirHandle) return null;

    try {
      const fileHandle = await dirHandle.getFileHandle(ENTRY_FILE_NAME, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(JSON.stringify(normalizeSnapshot(snapshot), null, 2));
      await writable.close();
      return {
        ok: true,
        mode: "directory",
        path: `${dirHandle.name}/${ENTRY_FILE_NAME}`,
        dirName: dirHandle.name,
      };
    } catch (_error) {
      return null;
    }
  }

  function downloadSnapshot(snapshot) {
    const blob = new Blob([JSON.stringify(normalizeSnapshot(snapshot), null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = ENTRY_FILE_NAME;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function writeWorkspaceEntry(snapshot) {
    return writeToDirectory(snapshot, false);
  }

  async function saveWorkspaceEntryByPicker(snapshot) {
    const saved = await writeToDirectory(snapshot, false);
    if (saved) return saved;

    const picked = await writeToDirectory(snapshot, true);
    if (picked) return picked;

    downloadSnapshot(snapshot);
    return { ok: true, mode: "download", path: ENTRY_FILE_NAME };
  }

  async function readWorkspaceEntry(options = {}) {
    const forcePick = options?.forcePick === true;
    const loaded = await readByDirectory(forcePick);
    if (loaded && loaded.snapshot && hasUsableSnapshot(loaded.snapshot)) {
      return loaded;
    }
    if (loaded && loaded.mode === "directory") {
      return loaded;
    }
    return null;
  }

  NS.flowFileStorage = {
    writeWorkspaceEntry,
    saveWorkspaceEntryByPicker,
    readWorkspaceEntry,
    pickWorkspaceDirectory,
  };
})();
