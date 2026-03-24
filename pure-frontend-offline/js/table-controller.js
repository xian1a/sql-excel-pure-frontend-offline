(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const dataEngine = NS.dataEngine;
  const renderers = NS.renderers;
  const sqlController = NS.sqlController;
  const ui = NS.ui;
  const status = NS.status;

  function copyText(text) {
    navigator.clipboard?.writeText(String(text || "")).catch(() => null);
  }

  function bindTableEvents(ctx, scheduleSaveFlow) {
    ctx.refs.tableList.addEventListener("click", (event) => {
      const actionElement = event.target.closest("[data-action]");
      if (!actionElement) return;

      const action = actionElement.dataset.action;
      const tableName = actionElement.dataset.table || "";
      const columnName = actionElement.dataset.column || "";

      if (action === "insert-select") {
        sqlController.insertAtCursor(ctx, `${ui.buildSelectSnippet(tableName)}\n`, scheduleSaveFlow);
        return;
      }

      if (action === "toggle-fields") {
        ctx.state.expandedTables[tableName] = !ctx.state.expandedTables[tableName];
        renderers.renderTables(ctx);
        return;
      }

      if (action === "copy-table") {
        copyText(tableName);
        status.updateStatus(ctx.refs, `已复制表名：${tableName}`);
        return;
      }

      if (action === "copy-structure") {
        const table = (ctx.state.tables || []).find((item) => item.tableName === tableName);
        if (!table) {
          status.updateStatus(ctx.refs, "未找到表结构");
          return;
        }
        const metaMap = {};
        for (const item of table.columnMeta || []) {
          if (item?.name) metaMap[item.name] = item;
        }
        const lines = (table.columns || []).map((name) => {
          const meta = metaMap[name] || {};
          const type = meta.type || "UNKNOWN";
          const nullable = meta.nullable ? "可空" : "非空";
          return `${name} ${type} ${nullable}`;
        });
        copyText(lines.join("\n"));
        status.updateStatus(ctx.refs, `已复制表结构：${tableName}`);
        return;
      }

      if (action === "drop-table") {
        ctx.state.tables = dataEngine.dropTable(tableName);
        renderers.renderTables(ctx);
        NS.flowController.persistActiveFlowTables(ctx);
        status.updateStatus(ctx.refs, `已删除表：${tableName}`);
        return;
      }

      if (action === "insert-column") {
        // 按用户要求：插入字段时不再自动加 []
        sqlController.insertAtCursor(ctx, `${columnName}`, scheduleSaveFlow);
      }
    });
  }

  NS.tableController = { bindTableEvents };
})();
