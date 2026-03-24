(function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  const SQL_KEYWORDS = [
    "SELECT",
    "FROM",
    "WHERE",
    "GROUP BY",
    "ORDER BY",
    "LIMIT",
    "JOIN",
    "LEFT JOIN",
    "RIGHT JOIN",
    "INNER JOIN",
    "FULL JOIN",
    "ON",
    "WITH",
    "AS",
    "INSERT",
    "UPDATE",
    "DELETE",
    "CREATE TABLE",
    "CREATE VIEW",
    "DROP TABLE",
    "ALTER TABLE",
    "SHOW TABLES",
    "DISTINCT",
    "COUNT",
    "SUM",
    "AVG",
    "MIN",
    "MAX",
    "CASE WHEN",
  ];
  const SQL_KEYWORD_HINTS = {
    SELECT: "查询数据并选择需要的列",
    FROM: "指定查询的数据来源表",
    WHERE: "按条件过滤行",
    "GROUP BY": "按字段分组汇总",
    "ORDER BY": "按字段排序结果",
    LIMIT: "限制返回行数",
    JOIN: "连接两张表的数据",
    "LEFT JOIN": "保留左表全部行并匹配右表",
    "RIGHT JOIN": "保留右表全部行并匹配左表",
    "INNER JOIN": "仅保留两表都匹配的行",
    "FULL JOIN": "保留两表全部行并匹配",
    ON: "指定表连接条件",
    WITH: "定义临时结果集（CTE）",
    AS: "为表或字段设置别名",
    INSERT: "向表中新增数据",
    UPDATE: "更新表中已有数据",
    DELETE: "删除满足条件的数据",
    "CREATE TABLE": "创建新表",
    "CREATE VIEW": "创建视图（虚拟表）",
    "DROP TABLE": "删除整张表",
    "ALTER TABLE": "修改表结构",
    "SHOW TABLES": "查看当前库中的所有表",
    DISTINCT: "去重后返回结果",
    COUNT: "统计行数或非空值数量",
    SUM: "求和",
    AVG: "求平均值",
    MIN: "求最小值",
    MAX: "求最大值",
    "CASE WHEN": "条件分支判断并返回不同结果",
  };

  let providerDisposable = null;
  let boundMonaco = null;
  let dynamicTableNames = [];
  let dynamicSchemaByTable = {};
  let themeDefined = false;
  let monacoEditor = null;
  let monacoApi = null;
  let resizeObserver = null;
  let pendingLayoutFrame = 0;

  function createRange(model, position) {
    const word = model.getWordUntilPosition(position);
    return {
      startLineNumber: position.lineNumber,
      endLineNumber: position.lineNumber,
      startColumn: word.startColumn,
      endColumn: word.endColumn,
    };
  }

  function stripIdentifierQuotes(value) {
    const text = String(value || "").trim();
    if (!text) return "";
    if (text.startsWith('"') && text.endsWith('"')) return text.slice(1, -1);
    if (text.startsWith("`") && text.endsWith("`")) return text.slice(1, -1);
    if (text.startsWith("[") && text.endsWith("]")) return text.slice(1, -1);
    return text;
  }

  function normalizeIdentifier(value) {
    return stripIdentifierQuotes(value).toLowerCase();
  }

  function quoteIdentifierIfNeeded(value) {
    const text = String(value || "");
    if (/^[A-Za-z_][A-Za-z0-9_$]*$/.test(text)) return text;
    return `"${text.replace(/"/g, '""')}"`;
  }

  function normalizeColumnName(column) {
    if (typeof column === "string") return column.trim();
    if (column && typeof column === "object" && column.name) return String(column.name).trim();
    return "";
  }

  function buildSchemaByTable(tableSchema) {
    const map = {};

    if (Array.isArray(tableSchema)) {
      for (const item of tableSchema) {
        const tableName = String(item?.tableName || "").trim();
        if (!tableName) continue;
        const columns = Array.isArray(item?.columns)
          ? item.columns.map(normalizeColumnName).filter(Boolean)
          : [];
        map[tableName] = Array.from(new Set(columns));
      }
      return map;
    }

    if (tableSchema && typeof tableSchema === "object") {
      for (const [tableName, columns] of Object.entries(tableSchema)) {
        const normalizedName = String(tableName || "").trim();
        if (!normalizedName) continue;
        const columnList = Array.isArray(columns) ? columns.map(normalizeColumnName).filter(Boolean) : [];
        map[normalizedName] = Array.from(new Set(columnList));
      }
    }

    return map;
  }

  function findCanonicalTableName(rawName) {
    const target = normalizeIdentifier(rawName);
    if (!target) return null;
    for (const name of dynamicTableNames) {
      if (normalizeIdentifier(name) === target) return name;
    }
    for (const name of Object.keys(dynamicSchemaByTable)) {
      if (normalizeIdentifier(name) === target) return name;
    }
    return null;
  }

  function getColumnsForTable(rawName) {
    const canonical = findCanonicalTableName(rawName);
    if (!canonical) return [];
    const columns = dynamicSchemaByTable[canonical];
    return Array.isArray(columns) ? columns : [];
  }

  function parseAliasMap(textBeforeCursor) {
    const aliasMap = {};
    const regex =
      /\b(?:from|join)\s+((?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_$]*)(?:\.(?:"[^"]+"|`[^`]+`|\[[^\]]+\]|[A-Za-z_][A-Za-z0-9_$]*))?)\s+(?:as\s+)?([A-Za-z_][A-Za-z0-9_$]*)/gi;

    let match = regex.exec(textBeforeCursor);
    while (match) {
      const sourceToken = String(match[1] || "");
      const aliasToken = normalizeIdentifier(match[2]);
      if (aliasToken) {
        const tableToken = sourceToken.split(".").at(-1) || sourceToken;
        const canonical = findCanonicalTableName(tableToken) || stripIdentifierQuotes(tableToken);
        if (canonical) aliasMap[aliasToken] = canonical;
      }
      match = regex.exec(textBeforeCursor);
    }
    return aliasMap;
  }

  function getReferenceBeforeCursor(model, position) {
    const linePrefix = model.getValueInRange({
      startLineNumber: position.lineNumber,
      startColumn: 1,
      endLineNumber: position.lineNumber,
      endColumn: position.column,
    });
    const match = /([A-Za-z_][A-Za-z0-9_$]*)\.\s*[A-Za-z0-9_$]*$/.exec(linePrefix);
    return match ? match[1] : "";
  }

  function collectAllColumns() {
    const map = new Map();
    for (const [tableName, columns] of Object.entries(dynamicSchemaByTable)) {
      for (const column of columns || []) {
        if (!map.has(column)) map.set(column, []);
        map.get(column).push(tableName);
      }
    }
    return map;
  }

  function setupSqlMonaco(monaco, options = {}) {
    const inputTableNames = Array.isArray(options)
      ? options
      : Array.isArray(options.tableNames)
        ? options.tableNames
        : [];
    const inputTableSchema = Array.isArray(options) ? [] : options.tableSchema;

    dynamicTableNames = Array.from(new Set(inputTableNames.filter(Boolean)));
    dynamicSchemaByTable = buildSchemaByTable(inputTableSchema);

    for (const tableName of Object.keys(dynamicSchemaByTable)) {
      if (!dynamicTableNames.includes(tableName)) dynamicTableNames.push(tableName);
    }

    if (!themeDefined) {
      monaco.editor.defineTheme("sql-workbench", {
        base: "vs",
        inherit: true,
        rules: [
          { token: "keyword.sql", foreground: "b95f4a", fontStyle: "bold" },
          { token: "string.sql", foreground: "7a6a61" },
          { token: "comment.sql", foreground: "a29590" },
        ],
        colors: {
          "editor.background": "#fffdfa",
          "editor.lineHighlightBackground": "#fff3ee",
          "editorGutter.background": "#fffdfa",
        },
      });
      themeDefined = true;
    }

    if (providerDisposable && boundMonaco === monaco) return;
    if (providerDisposable) {
      providerDisposable.dispose();
      providerDisposable = null;
    }

    boundMonaco = monaco;
    providerDisposable = monaco.languages.registerCompletionItemProvider("sql", {
      triggerCharacters: [" ", ".", ",", "("],
      provideCompletionItems(model, position) {
        const range = createRange(model, position);
        const textBeforeCursor = model.getValueInRange({
          startLineNumber: 1,
          startColumn: 1,
          endLineNumber: position.lineNumber,
          endColumn: position.column,
        });
        const aliasMap = parseAliasMap(textBeforeCursor);
        const reference = getReferenceBeforeCursor(model, position);
        const referencedTable = aliasMap[normalizeIdentifier(reference)] || reference;

        const keywordSuggestions = SQL_KEYWORDS.map((keyword) => ({
          label: keyword,
          kind: monaco.languages.CompletionItemKind.Keyword,
          insertText: keyword,
          detail: SQL_KEYWORD_HINTS[keyword] || "SQL 关键字",
          range,
        }));

        const tableSuggestions = dynamicTableNames.map((name) => ({
          label: name,
          kind: monaco.languages.CompletionItemKind.Struct,
          insertText: quoteIdentifierIfNeeded(name),
          detail: "Table",
          range,
        }));

        const scopedColumns = getColumnsForTable(referencedTable).map((column) => ({
          label: column,
          kind: monaco.languages.CompletionItemKind.Field,
          insertText: quoteIdentifierIfNeeded(column),
          detail: `${referencedTable || "table"} column`,
          range,
          sortText: "0",
        }));

        if (reference && scopedColumns.length) {
          return { suggestions: scopedColumns };
        }

        const allColumns = collectAllColumns();
        const columnSuggestions = Array.from(allColumns.entries()).map(([column, tables]) => ({
          label: column,
          kind: monaco.languages.CompletionItemKind.Field,
          insertText: quoteIdentifierIfNeeded(column),
          detail: `Column · ${tables.slice(0, 3).join(", ")}${tables.length > 3 ? "..." : ""}`,
          range,
        }));

        const tableColumnSuggestions = [];
        for (const [tableName, columns] of Object.entries(dynamicSchemaByTable)) {
          for (const column of columns || []) {
            tableColumnSuggestions.push({
              label: `${tableName}.${column}`,
              kind: monaco.languages.CompletionItemKind.Reference,
              insertText: `${quoteIdentifierIfNeeded(tableName)}.${quoteIdentifierIfNeeded(column)}`,
              detail: "Table field",
              range,
            });
          }
        }

        return {
          suggestions: [
            ...tableSuggestions,
            ...columnSuggestions,
            ...tableColumnSuggestions,
            ...keywordSuggestions,
          ],
        };
      },
    });
  }

  function loadMonaco() {
    return new Promise((resolve, reject) => {
      if (!window.require) {
        reject(new Error("Monaco loader 未加载"));
        return;
      }
      const baseUrl = new URL("./vendor/monaco/vs/", window.location.href).toString();
      const workerMain = new URL("./vendor/monaco/vs/base/worker/workerMain.js", window.location.href).toString();
      window.MonacoEnvironment = {
        getWorkerUrl() {
          const code = `self.MonacoEnvironment={baseUrl:'${baseUrl}'};importScripts('${workerMain}');`;
          return `data:text/javascript;charset=utf-8,${encodeURIComponent(code)}`;
        },
      };
      window.require.config({ paths: { vs: "./vendor/monaco/vs" } });
      window.require(["vs/editor/editor.main"], () => {
        resolve(window.monaco);
      }, reject);
    });
  }

  function createEditorAdapter(textarea, editor, monaco) {
    const listeners = {
      input: [],
      click: [],
      keyup: [],
    };

    function emit(type) {
      for (const fn of listeners[type] || []) {
        try {
          fn({ target: api });
        } catch (_error) {
          // no-op
        }
      }
    }

    function getOffsets() {
      const model = editor.getModel();
      const sel = editor.getSelection();
      if (!model || !sel) return { start: 0, end: 0 };
      return {
        start: model.getOffsetAt(sel.getStartPosition()),
        end: model.getOffsetAt(sel.getEndPosition()),
      };
    }

    const api = {
      addEventListener(type, handler) {
        if (!listeners[type]) listeners[type] = [];
        listeners[type].push(handler);
      },
      focus() {
        editor.focus();
      },
      setSelectionRange(start, end) {
        const model = editor.getModel();
        if (!model) return;
        const startPos = model.getPositionAt(Math.max(0, Number(start || 0)));
        const endPos = model.getPositionAt(Math.max(0, Number(end || 0)));
        editor.setSelection(new monaco.Range(startPos.lineNumber, startPos.column, endPos.lineNumber, endPos.column));
        emit("click");
      },
      get selectionStart() {
        return getOffsets().start;
      },
      get selectionEnd() {
        return getOffsets().end;
      },
      get value() {
        return editor.getValue();
      },
      set value(next) {
        const text = String(next ?? "");
        if (editor.getValue() !== text) {
          editor.setValue(text);
        }
        textarea.value = text;
      },
    };

    editor.onDidChangeModelContent(() => {
      textarea.value = editor.getValue();
      emit("input");
    });

    editor.onDidChangeCursorSelection(() => {
      emit("click");
      emit("keyup");
    });

    return api;
  }

  function requestEditorLayout() {
    if (!monacoEditor) return;
    if (pendingLayoutFrame) cancelAnimationFrame(pendingLayoutFrame);
    pendingLayoutFrame = requestAnimationFrame(() => {
      pendingLayoutFrame = 0;
      try {
        monacoEditor.layout();
      } catch (_error) {
        // no-op
      }
    });
  }

  function waitForHostVisible(host) {
    const MAX_FRAMES = 40;
    let frame = 0;
    return new Promise((resolve) => {
      const tick = () => {
        const rect = host.getBoundingClientRect();
        const visible =
          rect.width > 0 &&
          rect.height > 0 &&
          getComputedStyle(host).display !== "none" &&
          getComputedStyle(host).visibility !== "hidden";
        if (visible || frame >= MAX_FRAMES) {
          resolve();
          return;
        }
        frame += 1;
        requestAnimationFrame(tick);
      };
      tick();
    });
  }

  function bindLayoutObservers() {
    if (!monacoEditor) return;
    if (resizeObserver) {
      try {
        resizeObserver.disconnect();
      } catch (_error) {
        // no-op
      }
      resizeObserver = null;
    }
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => requestEditorLayout());
      const host = document.getElementById("sqlMonaco");
      if (host) resizeObserver.observe(host);
    }
    window.addEventListener("resize", requestEditorLayout);
  }

  async function init(ctx) {
    const textarea = ctx.refs.sqlEditor;
    const host = document.getElementById("sqlMonaco");
    if (!textarea || !host) return false;

    const monaco = await loadMonaco();
    monacoApi = monaco;

    setupSqlMonaco(monaco, {
      tableNames: (ctx.state.tables || []).map((t) => t.tableName),
      tableSchema: ctx.state.tables || [],
    });

    document.body.classList.add("monaco-enabled");
    await waitForHostVisible(host);

    monacoEditor = monaco.editor.create(host, {
      value: textarea.value || "",
      language: "sql",
      theme: "sql-workbench",
      minimap: { enabled: false },
      fontSize: 14,
      lineHeight: 25,
      suggestFontSize: 13,
      suggestLineHeight: 24,
      lineNumbers: "on",
      wordWrap: "on",
      scrollBeyondLastLine: false,
      automaticLayout: true,
      fixedOverflowWidgets: false,
      tabSize: 2,
      suggestOnTriggerCharacters: true,
      quickSuggestions: true,
      acceptSuggestionOnEnter: "off",
      acceptSuggestionOnCommitCharacter: false,
      suggest: {
        showStatusBar: false,
        showInlineDetails: true,
        preview: false,
      },
      bracketPairColorization: { enabled: true },
      cursorBlinking: "smooth",
    });

    monaco.editor.setTheme("sql-workbench");
    monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => ctx.refs.runCurrentBtn.click());
    monacoEditor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyF, () =>
      ctx.refs.formatBtn.click()
    );

    const adapter = createEditorAdapter(textarea, monacoEditor, monaco);
    ctx.refs.sqlEditor = adapter;
    ctx.state.useMonaco = true;
    bindLayoutObservers();
    requestAnimationFrame(() => requestEditorLayout());
    requestAnimationFrame(() => requestAnimationFrame(() => requestEditorLayout()));

    return true;
  }

  function updateSchema(tables) {
    if (!monacoApi) return;
    setupSqlMonaco(monacoApi, {
      tableNames: (tables || []).map((t) => t.tableName),
      tableSchema: tables || [],
    });
  }

  NS.monacoBridge = {
    init,
    updateSchema,
    layout: requestEditorLayout,
  };
})();
