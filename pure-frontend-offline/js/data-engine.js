(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const sanitizeTableName = NS.sqlUtils.sanitizeTableName;
  const tableMeta = new Map();

  function ensureAlaSql() {
    if (!window.alasql) {
      throw new Error("AlaSQL 未加载，请检查 vendor/alasql.min.js");
    }
    return window.alasql;
  }

  function inferColumns(rows = [], fallback = []) {
    if (rows.length && typeof rows[0] === "object" && !Array.isArray(rows[0])) {
      const keys = new Set();
      for (const row of rows) {
        Object.keys(row || {}).forEach((key) => keys.add(key));
      }
      return Array.from(keys);
    }
    if (rows.length && Array.isArray(rows[0])) {
      return rows[0].map((_item, idx) => `c${idx + 1}`);
    }
    return fallback;
  }

  function normalizeRows(rows = [], columns = []) {
    if (!rows.length) return [];
    if (typeof rows[0] === "object" && !Array.isArray(rows[0])) {
      return rows.map((row) => {
        const next = {};
        for (const col of columns) {
          next[col] = row[col] ?? null;
        }
        return next;
      });
    }
    if (Array.isArray(rows[0])) {
      return rows.map((arr) => {
        const next = {};
        columns.forEach((col, idx) => {
          next[col] = arr[idx] ?? null;
        });
        return next;
      });
    }
    return rows.map((value) => ({ value }));
  }

  function detectValueType(value) {
    if (value === null || value === undefined) return "NULL";
    if (value instanceof Date) return "DATETIME";
    const t = typeof value;
    if (t === "number") return Number.isInteger(value) ? "INT" : "FLOAT";
    if (t === "boolean") return "BOOLEAN";
    if (t === "string") {
      const text = value.trim();
      if (!text) return "TEXT";
      if (/^[-+]?\d+$/.test(text)) return "INT_STR";
      if (/^[-+]?\d*\.\d+$/.test(text)) return "FLOAT_STR";
      if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}(?:[ T]\d{1,2}:\d{1,2}(?::\d{1,2})?)?$/.test(text)) return "DATETIME_STR";
      return "TEXT";
    }
    if (t === "object") return "JSON";
    return "TEXT";
  }

  function mergeTypes(types) {
    const set = new Set(types.filter((t) => t && t !== "NULL"));
    if (!set.size) return "UNKNOWN";
    if (set.size === 1) {
      const single = Array.from(set)[0];
      if (single === "INT_STR" || single === "FLOAT_STR") return "NUMBER";
      if (single === "DATETIME_STR") return "DATETIME";
      return single;
    }
    if (set.has("INT") || set.has("FLOAT") || set.has("INT_STR") || set.has("FLOAT_STR")) {
      const numericOnly = Array.from(set).every((v) => ["INT", "FLOAT", "INT_STR", "FLOAT_STR"].includes(v));
      if (numericOnly) return "NUMBER";
    }
    return "MIXED";
  }

  function inferColumnMeta(rows = [], columns = []) {
    const sample = Array.isArray(rows) ? rows.slice(0, 500) : [];
    return columns.map((name) => {
      const types = [];
      let nullCount = 0;
      for (const row of sample) {
        const value = row?.[name];
        const t = detectValueType(value);
        types.push(t);
        if (t === "NULL") nullCount += 1;
      }
      const nonNull = sample.length - nullCount;
      return {
        name,
        type: mergeTypes(types),
        nullable: nullCount > 0,
        sampleCount: sample.length,
        nonNullCount: nonNull,
      };
    });
  }

  function buildCatalog() {
    const alasql = ensureAlaSql();
    const list = [];
    for (const [tableName, tableObj] of Object.entries(alasql.tables || {})) {
      if (!tableName || tableName.startsWith("_")) continue;
      const data = Array.isArray(tableObj?.data) ? tableObj.data : [];
      const columnFromDef = Array.isArray(tableObj?.columns)
        ? tableObj.columns.map((col) => col?.columnid).filter(Boolean)
        : [];
      const columns = inferColumns(data, columnFromDef);
      const normalized = normalizeRows(data, columns);
      const columnMeta = inferColumnMeta(normalized, columns);

      list.push({
        tableName,
        columns,
        columnMeta,
        rowCount: data.length,
        source: tableMeta.get(tableName)?.source || "SQL",
        sheetName: tableMeta.get(tableName)?.sheetName || "",
      });
    }

    list.sort((a, b) => a.tableName.localeCompare(b.tableName, "zh-CN"));
    return list;
  }

  function cloneRows(rows) {
    if (!Array.isArray(rows)) return [];
    if (typeof structuredClone === "function") {
      try {
        return structuredClone(rows);
      } catch (_error) {
        // fallback below
      }
    }
    try {
      return JSON.parse(JSON.stringify(rows));
    } catch (_error) {
      return rows.map((row) => ({ ...(row || {}) }));
    }
  }

  function resetTable(name, rows, columns) {
    const alasql = ensureAlaSql();
    alasql(`DROP TABLE IF EXISTS [${name}]`);
    alasql(`CREATE TABLE [${name}]`);
    alasql.tables[name].data = normalizeRows(rows, columns);
  }

  function clearAllTables() {
    const alasql = ensureAlaSql();
    for (const tableName of Object.keys(alasql.tables || {})) {
      if (!tableName || tableName.startsWith("_")) continue;
      alasql(`DROP TABLE IF EXISTS [${tableName}]`);
    }
    tableMeta.clear();
  }

  function sheetToRows(sheet) {
    const rows = window.XLSX.utils.sheet_to_json(sheet, {
      defval: null,
      raw: true,
    });

    if (rows.length) {
      const columns = inferColumns(rows);
      return { rows: normalizeRows(rows, columns), columns };
    }

    const aoa = window.XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      raw: true,
    });
    if (!aoa.length) {
      return { rows: [], columns: [] };
    }

    const head = Array.isArray(aoa[0]) ? aoa[0].map((v, idx) => String(v || `c${idx + 1}`)) : [];
    return { rows: [], columns: head };
  }

  async function parseUploadFile(file) {
    if (!window.XLSX) {
      throw new Error("XLSX 未加载，请检查 vendor/xlsx.full.min.js");
    }

    const arrayBuffer = await file.arrayBuffer();
    const workbook = window.XLSX.read(arrayBuffer, { type: "array" });
    const baseName = String(file.name || "file").replace(/\.[^.]+$/, "");

    const sheets = (workbook.SheetNames || []).map((sheetName, idx) => {
      const sheet = workbook.Sheets[sheetName];
      const parsed = sheetToRows(sheet);
      const fallback = `${sanitizeTableName(baseName, "table")}_${idx + 1}`;
      const tableName = sanitizeTableName(`${baseName}_${sheetName}`, fallback);
      return {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${idx}`,
        sheetName,
        selected: idx === 0,
        tableName,
        rows: parsed.rows,
        columns: parsed.columns,
      };
    });

    return {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      fileName: file.name,
      kind: (file.name.split(".").pop() || "").toLowerCase(),
      sheets,
    };
  }

  function importSheets(upload, optionsBySheet = {}) {
    const imported = [];
    for (const sheet of upload.sheets || []) {
      const options = optionsBySheet[sheet.id] || {};
      if (!options.selected) continue;

      const tableName = sanitizeTableName(options.tableName || sheet.tableName, `table_${Date.now()}`);
      const overwrite = options.overwrite !== false;
      const exists = buildCatalog().some((item) => item.tableName === tableName);
      if (exists && !overwrite) {
        throw new Error(`表 ${tableName} 已存在，请勾选覆盖或修改表名`);
      }

      resetTable(tableName, sheet.rows, sheet.columns);
      tableMeta.set(tableName, {
        source: upload.fileName,
        sheetName: sheet.sheetName,
        updatedAt: new Date().toISOString(),
      });

      imported.push(tableName);
    }

    return {
      imported,
      tables: buildCatalog(),
    };
  }

  function dropTable(tableName) {
    const name = String(tableName || "").trim();
    if (!name) return buildCatalog();
    const alasql = ensureAlaSql();
    alasql(`DROP TABLE IF EXISTS [${name}]`);
    tableMeta.delete(name);
    return buildCatalog();
  }

  function exportTablesSnapshot() {
    const alasql = ensureAlaSql();
    const snapshot = [];
    for (const [tableName, tableObj] of Object.entries(alasql.tables || {})) {
      if (!tableName || tableName.startsWith("_")) continue;
      const data = Array.isArray(tableObj?.data) ? tableObj.data : [];
      const columnFromDef = Array.isArray(tableObj?.columns)
        ? tableObj.columns.map((col) => col?.columnid).filter(Boolean)
        : [];
      const columns = inferColumns(data, columnFromDef);
      const normalizedRows = normalizeRows(data, columns);
      const meta = tableMeta.get(tableName) || {};
      snapshot.push({
        tableName,
        columns,
        rows: cloneRows(normalizedRows),
        source: meta.source || "SQL",
        sheetName: meta.sheetName || "",
      });
    }
    snapshot.sort((a, b) => a.tableName.localeCompare(b.tableName, "zh-CN"));
    return snapshot;
  }

  function loadTablesSnapshot(snapshot) {
    clearAllTables();
    const list = Array.isArray(snapshot) ? snapshot : [];
    for (const item of list) {
      const tableName = sanitizeTableName(item?.tableName, "");
      if (!tableName) continue;
      const columns = Array.isArray(item?.columns) ? item.columns.map(String) : [];
      const rows = Array.isArray(item?.rows) ? item.rows : [];
      resetTable(tableName, rows, columns);
      tableMeta.set(tableName, {
        source: item?.source || "RESTORE",
        sheetName: item?.sheetName || "",
        updatedAt: new Date().toISOString(),
      });
    }
    return buildCatalog();
  }

  function normalizeQueryResult(raw) {
    if (Array.isArray(raw)) {
      if (!raw.length) return { columns: [], rows: [], rowCount: 0 };
      if (typeof raw[0] === "object" && !Array.isArray(raw[0])) {
        const columns = inferColumns(raw);
        return { columns, rows: normalizeRows(raw, columns), rowCount: raw.length };
      }
      if (Array.isArray(raw[0])) {
        const columns = inferColumns(raw);
        return { columns, rows: normalizeRows(raw, columns), rowCount: raw.length };
      }
      return {
        columns: ["value"],
        rows: raw.map((value) => ({ value })),
        rowCount: raw.length,
      };
    }

    if (raw && typeof raw === "object") {
      return {
        columns: Object.keys(raw),
        rows: [raw],
        rowCount: 1,
      };
    }

    return {
      columns: ["value"],
      rows: [{ value: raw }],
      rowCount: 1,
    };
  }

  function normalizeSqlForAlaSql(sql) {
    const source = String(sql || "").trim();
    if (!source) return "";

    let out = "";
    let inSingle = false;
    for (let i = 0; i < source.length; i += 1) {
      const ch = source[i];
      const prev = source[i - 1];
      if (ch === "'" && prev !== "\\") {
        inSingle = !inSingle;
        out += ch;
        continue;
      }
      if (!inSingle && ch === '"') {
        let j = i + 1;
        let found = false;
        while (j < source.length) {
          if (source[j] === '"' && source[j - 1] !== "\\") {
            found = true;
            break;
          }
          j += 1;
        }
        if (found) {
          const ident = source.slice(i + 1, j).replace(/]/g, "]]"
          );
          out += `[${ident}]`;
          i = j;
          continue;
        }
      }
      out += ch;
    }
    return out;
  }

  const PREVIEW_LIMIT = 200;

  function stripTrailingSemicolon(sql) {
    return String(sql || "").replace(/;\s*$/g, "").trim();
  }

  function isPreviewableQuery(sql) {
    const text = stripTrailingSemicolon(sql).replace(/^\(+\s*/, "").toUpperCase();
    return /^(SELECT|WITH)\b/.test(text);
  }

  function buildPreviewSql(sql) {
    const inner = stripTrailingSemicolon(sql);
    return `SELECT * FROM (${inner}) AS __xuexue_preview LIMIT ${PREVIEW_LIMIT}`;
  }

  function buildCountSql(sql) {
    const inner = stripTrailingSemicolon(sql);
    return `SELECT COUNT(*) AS __xuexue_total_count FROM (${inner}) AS __xuexue_count`;
  }

  function resolveCountValue(raw) {
    const table = normalizeQueryResult(raw);
    const first = Array.isArray(table.rows) && table.rows.length ? table.rows[0] : null;
    if (!first || typeof first !== "object") return null;
    const key = Object.keys(first)[0];
    const value = Number(first[key]);
    return Number.isFinite(value) ? value : null;
  }

  function runSqlStatement(sql) {
    const alasql = ensureAlaSql();
    const statement = normalizeSqlForAlaSql(sql);
    const previewMode = isPreviewableQuery(statement);
    const executable = previewMode ? buildPreviewSql(statement) : statement;
    const startedAt = performance.now();
    try {
      const raw = alasql(executable);
      const table = normalizeQueryResult(raw);
      let totalRowCount = table.rowCount;
      if (previewMode) {
        try {
          const countRaw = alasql(buildCountSql(statement));
          const counted = resolveCountValue(countRaw);
          if (Number.isFinite(counted)) totalRowCount = counted;
        } catch (_countError) {
          // ignore
        }
      }
      const duration = Math.round(performance.now() - startedAt);
      return {
        status: "success",
        output: previewMode ? `执行成功 (${duration} ms)，预览前 ${PREVIEW_LIMIT} 行` : `执行成功 (${duration} ms)`,
        duration,
        table: {
          columns: table.columns,
          rows: table.rows,
          rowCount: table.rowCount,
          totalRowCount,
          previewLimit: previewMode ? PREVIEW_LIMIT : 0,
          truncated: previewMode && totalRowCount > table.rowCount,
        },
        tables: buildCatalog(),
      };
    } catch (error) {
      return {
        status: "error",
        output: String(error?.message || error),
        duration: Math.round(performance.now() - startedAt),
        tables: buildCatalog(),
      };
    }
  }

  function runSqlForExport(sql) {
    const alasql = ensureAlaSql();
    const statement = normalizeSqlForAlaSql(sql);
    const startedAt = performance.now();
    try {
      const raw = alasql(statement);
      const table = normalizeQueryResult(raw);
      const duration = Math.round(performance.now() - startedAt);
      return {
        status: "success",
        output: `执行成功 (${duration} ms)`,
        duration,
        table: {
          columns: table.columns,
          rows: table.rows,
          allRows: table.rows,
          rowCount: table.rowCount,
          truncated: false,
        },
      };
    } catch (error) {
      return {
        status: "error",
        output: String(error?.message || error),
        duration: Math.round(performance.now() - startedAt),
      };
    }
  }

  function getCatalog() {
    return buildCatalog();
  }

  NS.dataEngine = {
    parseUploadFile,
    importSheets,
    dropTable,
    exportTablesSnapshot,
    loadTablesSnapshot,
    clearAllTables,
    runSqlStatement,
    runSqlForExport,
    getCatalog,
  };
})();
