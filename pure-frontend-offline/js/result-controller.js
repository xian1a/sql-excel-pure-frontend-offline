(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const dataEngine = NS.dataEngine;
  const renderers = NS.renderers;
  const status = NS.status;

  function clearResults(ctx) {
    ctx.state.results = [];
    ctx.state.activeResultId = "";
    ctx.state.exportSelectedResultIds = {};
    ctx.state.resultViewById = {};
    renderers.renderResults(ctx);
    status.updateStatus(ctx.refs, "已清空结果");
  }

  function getResultView(ctx, resultId) {
    const id = String(resultId || "");
    if (!id) return { page: 1, pageSize: 50 };
    if (!ctx.state.resultViewById[id]) {
      ctx.state.resultViewById[id] = { page: 1, pageSize: 50 };
    }
    return ctx.state.resultViewById[id];
  }

  function nowStamp() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(
      d.getSeconds()
    )}`;
  }

  function pickResultsByMode(ctx, mode) {
    const all = Array.isArray(ctx.state.results) ? ctx.state.results : [];
    const active = all.find((item) => item.id === ctx.state.activeResultId) || null;
    const selected = all.filter((item) => ctx.state.exportSelectedResultIds[item.id]);

    if (mode === "current") {
      return active ? [active] : [];
    }
    if (mode === "selected") {
      return selected.length ? selected : active ? [active] : [];
    }
    return all;
  }

  function getExportColumns(table, rows) {
    if (Array.isArray(table?.columns) && table.columns.length) {
      return table.columns.map((col) => String(col));
    }
    if (rows.length && rows[0] && typeof rows[0] === "object" && !Array.isArray(rows[0])) {
      return Object.keys(rows[0]);
    }
    return [];
  }

  function toCellValue(value) {
    if (value === null || value === undefined) return "";
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "object") {
      try {
        return JSON.stringify(value);
      } catch (_error) {
        return String(value);
      }
    }
    return value;
  }

  function sanitizeSheetName(name, index, usedNames) {
    const raw = String(name || `Query_${index + 1}`)
      .replace(/[\\/?*\[\]:]/g, "_")
      .replace(/\s+/g, " ")
      .trim();
    const base = (raw || `Query_${index + 1}`).slice(0, 31);

    let candidate = base;
    let i = 1;
    while (usedNames.has(candidate)) {
      const suffix = `_${i}`;
      candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
      i += 1;
    }
    usedNames.add(candidate);
    return candidate;
  }

  function stripLeadingComments(sql) {
    let text = String(sql || "").trim();
    let changed = true;
    while (changed && text) {
      changed = false;
      if (text.startsWith("--")) {
        const idx = text.indexOf("\n");
        text = idx >= 0 ? text.slice(idx + 1).trimStart() : "";
        changed = true;
        continue;
      }
      if (text.startsWith("/*")) {
        const idx = text.indexOf("*/");
        text = idx >= 0 ? text.slice(idx + 2).trimStart() : "";
        changed = true;
      }
    }
    return text;
  }

  function isReadOnlySql(statement) {
    const text = stripLeadingComments(statement).replace(/^\(+\s*/, "").toUpperCase();
    return /^(SELECT|WITH|SHOW|DESCRIBE|DESC|PRAGMA|EXPLAIN)\b/.test(text);
  }

  function rerunResultForExport(resultItem) {
    const statement = String(resultItem?.statement || "").trim();
    if (!statement) {
      return { ok: false, reason: "empty" };
    }
    if (!isReadOnlySql(statement)) {
      return { ok: false, reason: "non_readonly" };
    }

    const rerun = dataEngine.runSqlForExport(statement);
    if (!rerun || rerun.status !== "success") {
      return { ok: false, reason: "rerun_error", error: rerun?.output || "执行失败" };
    }

    const table = rerun.table || {};
    const rows = Array.isArray(table.allRows)
      ? table.allRows
      : Array.isArray(table.rows)
      ? table.rows
      : [];
    const columns = getExportColumns(table, rows);

    return {
      ok: true,
      title: resultItem?.title || "Query",
      columns,
      rows,
    };
  }

  function appendSheet(workbook, rerunData, index, usedNames) {
    const title = rerunData?.title || `Query ${index + 1}`;
    const rows = Array.isArray(rerunData?.rows) ? rerunData.rows : [];
    const columns = Array.isArray(rerunData?.columns) ? rerunData.columns : [];

    const sheetName = sanitizeSheetName(title, index, usedNames);
    let aoa = [];

    if (!columns.length && !rows.length) {
      aoa = [["无数据"]];
    } else {
      aoa = [columns];
      for (const row of rows) {
        const line = columns.map((col) => toCellValue(row?.[col]));
        aoa.push(line);
      }
      if (aoa.length === 1) {
        aoa.push(columns.map(() => ""));
      }
    }

    const ws = window.XLSX.utils.aoa_to_sheet(aoa);
    window.XLSX.utils.book_append_sheet(workbook, ws, sheetName);
  }

  function exportData(ctx, mode) {
    if (!window.XLSX) {
      status.updateStatus(ctx.refs, "导出失败：未加载 XLSX 组件");
      return;
    }

    const picked = pickResultsByMode(ctx, mode);
    if (!picked.length) {
      status.updateStatus(ctx.refs, "没有可导出的查询结果");
      return;
    }

    const exportable = picked.filter((item) => String(item?.result?.status || "") === "success");
    if (!exportable.length) {
      status.updateStatus(ctx.refs, "没有可导出的成功结果（错误结果不导出）");
      return;
    }

    const rerunOk = [];
    let skippedNonReadonly = 0;
    let rerunFailed = 0;
    for (const item of exportable) {
      const rerun = rerunResultForExport(item);
      if (rerun.ok) {
        rerunOk.push(rerun);
      } else if (rerun.reason === "non_readonly" || rerun.reason === "empty") {
        skippedNonReadonly += 1;
      } else {
        rerunFailed += 1;
      }
    }

    if (!rerunOk.length) {
      status.updateStatus(
        ctx.refs,
        skippedNonReadonly
          ? "导出失败：未找到可重跑导出的只读 SQL（SELECT/WITH/SHOW 等）"
          : "导出失败：重跑 SQL 失败"
      );
      return;
    }

    const wb = window.XLSX.utils.book_new();
    const usedNames = new Set();
    rerunOk.forEach((item, index) => appendSheet(wb, item, index, usedNames));

    const suffix = nowStamp();
    let fileName = `query_data_${suffix}.xlsx`;
    if (mode === "current") fileName = `current_query_data_${suffix}.xlsx`;
    if (mode === "selected") fileName = `selected_query_data_${suffix}.xlsx`;
    if (mode === "all") fileName = `all_query_data_${suffix}.xlsx`;

    window.XLSX.writeFile(wb, fileName, { compression: true });
    const extras = [];
    if (skippedNonReadonly) extras.push(`跳过非只读 SQL ${skippedNonReadonly} 条`);
    if (rerunFailed) extras.push(`重跑失败 ${rerunFailed} 条`);
    const extraText = extras.length ? `，${extras.join("，")}` : "";
    status.updateStatus(ctx.refs, `已导出数据（${rerunOk.length} 条）${extraText}`);
  }

  function bindResultEvents(ctx) {
    ctx.refs.resultTabs.addEventListener("click", (event) => {
      const actionElement = event.target.closest("[data-action]");
      if (!actionElement) return;

      const action = actionElement.dataset.action;
      const resultId = actionElement.dataset.resultId;

      if (action === "toggle-export-result") {
        event.stopPropagation();
        const next = !ctx.state.exportSelectedResultIds[resultId];
        ctx.state.exportSelectedResultIds[resultId] = next;
        renderers.renderResults(ctx);
        return;
      }

      if (action === "switch-result") {
        ctx.state.activeResultId = resultId;
        getResultView(ctx, resultId);
        renderers.renderResults(ctx);
        return;
      }

      if (action === "close-result") {
        event.stopPropagation();
        const index = ctx.state.results.findIndex((item) => item.id === resultId);
        if (index < 0) return;
        ctx.state.results.splice(index, 1);
        delete ctx.state.exportSelectedResultIds[resultId];
        delete ctx.state.resultViewById[resultId];
        if (ctx.state.activeResultId === resultId) {
          ctx.state.activeResultId = ctx.state.results[Math.max(0, index - 1)]?.id || "";
        }
        renderers.renderResults(ctx);
      }
    });

    ctx.refs.resultBody.addEventListener("click", (event) => {
      const actionElement = event.target.closest("[data-action]");
      if (!actionElement) return;
      const action = actionElement.dataset.action;
      if (action === "export-data-current") {
        exportData(ctx, "current");
      } else if (action === "export-data-selected") {
        exportData(ctx, "selected");
      } else if (action === "export-data-all") {
        exportData(ctx, "all");
      } else if (action === "result-page-first") {
        const rid = actionElement.dataset.resultId || ctx.state.activeResultId;
        const view = getResultView(ctx, rid);
        view.page = 1;
        renderers.renderResults(ctx);
      } else if (action === "result-page-prev") {
        const rid = actionElement.dataset.resultId || ctx.state.activeResultId;
        const view = getResultView(ctx, rid);
        view.page = Math.max(1, Number(view.page || 1) - 1);
        renderers.renderResults(ctx);
      } else if (action === "result-page-next") {
        const rid = actionElement.dataset.resultId || ctx.state.activeResultId;
        const view = getResultView(ctx, rid);
        view.page = Number(view.page || 1) + 1;
        renderers.renderResults(ctx);
      } else if (action === "result-page-last") {
        const rid = actionElement.dataset.resultId || ctx.state.activeResultId;
        const totalPages = Math.max(1, Number(actionElement.dataset.totalPages || 1));
        const view = getResultView(ctx, rid);
        view.page = totalPages;
        renderers.renderResults(ctx);
      }
    });

    ctx.refs.resultBody.addEventListener("change", (event) => {
      const actionElement = event.target.closest("[data-action]");
      if (!actionElement) return;
      if (actionElement.dataset.action !== "result-page-size") return;
      const rid = actionElement.dataset.resultId || ctx.state.activeResultId;
      const view = getResultView(ctx, rid);
      const size = Math.max(10, Number(actionElement.value || 50));
      view.pageSize = size;
      view.page = 1;
      renderers.renderResults(ctx);
    });

    for (const button of ctx.refs.resultTabBtns) {
      button.addEventListener("click", () => {
        ctx.state.activeContentTab = button.dataset.tab;
        renderers.markActiveSubtab(ctx);
        renderers.renderResults(ctx);
      });
    }
  }

  NS.resultController = {
    clearResults,
    bindResultEvents,
  };
})();
