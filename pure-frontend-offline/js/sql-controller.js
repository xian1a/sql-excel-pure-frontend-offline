(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const dataEngine = NS.dataEngine;
  const sqlUtils = NS.sqlUtils;
  const renderers = NS.renderers;
  const resultController = NS.resultController;
  const status = NS.status;

  function appendResult(ctx, statement, result) {
    ctx.state.queryCounter += 1;
    const tab = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      title: `Query ${ctx.state.queryCounter} · ${sqlUtils.nowLabel()}`,
      statement,
      result,
    };
    ctx.state.results.push(tab);
    if (ctx.state.results.length > 40) {
      ctx.state.results.splice(0, ctx.state.results.length - 40);
    }
    ctx.state.activeResultId = tab.id;
  }

  function runStatements(ctx, statements) {
    if (!statements.length) {
      status.updateStatus(ctx.refs, "SQL 为空，未执行");
      return;
    }

    let hasError = false;
    for (const statement of statements) {
      const result = dataEngine.runSqlStatement(statement);
      appendResult(ctx, statement, result);
      ctx.state.tables = result.tables || dataEngine.getCatalog();
      if (result.status === "error") {
        hasError = true;
        break;
      }
    }

    renderers.renderTables(ctx);
    renderers.renderResults(ctx);
    NS.flowController.persistActiveFlowTables(ctx);
    status.updateStatus(ctx.refs, hasError ? "执行中断：存在错误" : `执行完成，共 ${statements.length} 条语句`);
  }

  function insertAtCursor(ctx, text, scheduleSaveFlow) {
    const textarea = ctx.refs.sqlEditor;
    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    textarea.value = `${before}${text}${after}`;
    const cursor = start + text.length;
    textarea.setSelectionRange(cursor, cursor);
    textarea.focus();
    scheduleSaveFlow(ctx);
  }

  function bindSqlEvents(ctx, scheduleSaveFlow) {
    ctx.refs.runCurrentBtn.addEventListener("click", () => {
      const selected = ctx.refs.sqlEditor.value
        .slice(ctx.refs.sqlEditor.selectionStart, ctx.refs.sqlEditor.selectionEnd)
        .trim();
      const target = selected || ctx.refs.sqlEditor.value.trim();
      runStatements(ctx, sqlUtils.splitSqlStatements(target));
    });

    ctx.refs.runAllBtn.addEventListener("click", () => {
      runStatements(ctx, sqlUtils.splitSqlStatements(ctx.refs.sqlEditor.value));
    });

    ctx.refs.formatBtn.addEventListener("click", () => {
      ctx.refs.sqlEditor.value = sqlUtils.formatSqlText(ctx.refs.sqlEditor.value);
      scheduleSaveFlow(ctx);
      status.updateStatus(ctx.refs, "SQL 已格式化");
    });

    ctx.refs.clearResultsBtn.addEventListener("click", () => {
      resultController.clearResults(ctx);
    });
  }

  NS.sqlController = {
    insertAtCursor,
    bindSqlEvents,
  };
})();
