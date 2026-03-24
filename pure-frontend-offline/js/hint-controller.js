(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const KEYWORDS = [
    "SELECT",
    "FROM",
    "WHERE",
    "GROUP BY",
    "ORDER BY",
    "HAVING",
    "LIMIT",
    "LEFT JOIN",
    "RIGHT JOIN",
    "INNER JOIN",
    "ON",
    "CREATE TABLE",
    "INSERT INTO",
    "UPDATE",
    "DELETE",
  ];

  function unique(items) {
    return Array.from(new Set(items.filter(Boolean)));
  }

  function getToken(text, cursor) {
    const left = String(text || "").slice(0, cursor);
    const match = left.match(/[\w.\u4e00-\u9fa5]+$/);
    return match ? match[0] : "";
  }

  function collectHints(ctx) {
    const tables = (ctx.state.tables || []).map((t) => t.tableName);
    const columns = [];
    for (const table of ctx.state.tables || []) {
      for (const col of table.columns || []) {
        columns.push(col);
        columns.push(`${table.tableName}.${col}`);
      }
    }
    return unique([...KEYWORDS, ...tables, ...columns]);
  }

  function renderHintBar(ctx, token, suggestions) {
    const bar = ctx.refs.sqlHintBar;
    if (!bar) return;

    if (!suggestions.length) {
      bar.innerHTML = '<span class="sql-hint-placeholder">输入 SQL 时这里会出现表名/字段提示</span>';
      return;
    }

    const chips = suggestions
      .slice(0, 16)
      .map(
        (hint) =>
          `<button class="sql-hint-chip" data-action="insert-hint" data-hint="${NS.sqlUtils.escapeHtml(hint)}">${NS.sqlUtils.escapeHtml(
            hint
          )}</button>`
      )
      .join("");

    bar.innerHTML = chips;
    bar.dataset.token = token;
  }

  function insertHint(ctx, hint) {
    const editor = ctx.refs.sqlEditor;
    const cursor = editor.selectionStart || 0;
    const text = editor.value;
    const token = getToken(text, cursor);
    const start = token ? cursor - token.length : cursor;
    const before = text.slice(0, start);
    const after = text.slice(cursor);
    const next = `${before}${hint}${after}`;
    editor.value = next;
    const pos = start + hint.length;
    editor.setSelectionRange(pos, pos);
    editor.focus();
    NS.flowController.scheduleSaveFlow(ctx);
    refreshHints(ctx);
  }

  function suggest(ctx) {
    const editor = ctx.refs.sqlEditor;
    const cursor = editor.selectionStart || 0;
    const token = getToken(editor.value, cursor);
    const pool = collectHints(ctx);

    if (!token) {
      renderHintBar(ctx, "", pool.slice(0, 10));
      return;
    }

    const lower = token.toLowerCase();
    const suggestions = pool.filter((item) => item.toLowerCase().includes(lower));
    renderHintBar(ctx, token, suggestions);
  }

  function refreshHints(ctx) {
    suggest(ctx);
  }

  function bindHintEvents(ctx) {
    const editor = ctx.refs.sqlEditor;
    const bar = ctx.refs.sqlHintBar;
    if (!editor || !bar) return;

    const onEditorUpdate = () => {
      suggest(ctx);
    };

    editor.addEventListener("input", onEditorUpdate);
    editor.addEventListener("click", onEditorUpdate);
    editor.addEventListener("keyup", onEditorUpdate);

    bar.addEventListener("click", (event) => {
      const btn = event.target.closest("[data-action='insert-hint']");
      if (!btn) return;
      insertHint(ctx, btn.dataset.hint || "");
    });

    window.addEventListener("xuexue:tables-updated", () => {
      suggest(ctx);
    });

    suggest(ctx);
  }

  NS.hintController = {
    bindHintEvents,
    refreshHints,
  };
})();
