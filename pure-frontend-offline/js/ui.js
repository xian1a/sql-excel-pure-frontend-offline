(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const { escapeHtml, formatCell } = NS.sqlUtils;

  function renderFlowOptions(flows, selectedFlowId) {
    return (flows || [])
      .map(
        (flow) =>
          `<option value="${escapeHtml(flow.id)}" ${flow.id === selectedFlowId ? "selected" : ""}>${escapeHtml(flow.name)}</option>`
      )
      .join("");
  }

  function renderUploadList(uploads) {
    if (!uploads.length) {
      return '<div class="empty">上传 Excel/CSV 后会在这里显示可导入的 sheet</div>';
    }

    return uploads
      .map((upload) => {
        const sheets = (upload.sheets || [])
          .map(
            (sheet) => `
          <div class="sheet-row" data-upload-id="${escapeHtml(upload.id)}" data-sheet-id="${escapeHtml(sheet.id)}">
            <label><input type="checkbox" data-action="toggle-sheet" ${sheet.selected ? "checked" : ""}/> 选择</label>
            <div class="sheet-name">${escapeHtml(sheet.sheetName)}</div>
            <input data-action="table-name" name="tableName" value="${escapeHtml(sheet.tableName)}" placeholder="导入表名" />
            <label class="overwrite"><input type="checkbox" data-action="overwrite-sheet" checked /> 覆盖</label>
          </div>
        `
          )
          .join("");

        return `
        <article class="upload-card" data-upload-id="${escapeHtml(upload.id)}">
          <div class="upload-title">${escapeHtml(upload.fileName)}</div>
          <div class="upload-sheets">${sheets}</div>
          <div class="upload-actions">
            <button data-action="import-upload" class="btn primary">导入选中</button>
            <button data-action="remove-upload" class="btn">移除</button>
          </div>
        </article>
      `;
      })
      .join("");
  }

  function quoteIdentifierDouble(name) {
    return `"${String(name || "").replace(/"/g, '""')}"`;
  }

  function renderTableList(tables, expanded = {}) {
    if (!tables.length) {
      return '<div class="empty">暂无表，先导入文件。</div>';
    }

    return tables
      .map((table) => {
        const isExpanded = !!expanded[table.tableName];
        const columnMetaMap = {};
        for (const item of table.columnMeta || []) {
          if (item?.name) columnMetaMap[item.name] = item;
        }
        const columnsHtml = isExpanded
          ? (table.columns || [])
              .map((col) => {
                const meta = columnMetaMap[col] || {};
                const type = meta.type || "UNKNOWN";
                const nullableText = meta.nullable ? "可空" : "非空";
                return `
                <button class="field-chip" data-action="insert-column" data-table="${escapeHtml(table.tableName)}" data-column="${escapeHtml(
                  col
                )}" title="${escapeHtml(`${col} | ${type} | ${nullableText}`)}">
                  <span class="field-line">${escapeHtml(col)}&nbsp;&nbsp;${escapeHtml(type)}&nbsp;&nbsp;${escapeHtml(
                    nullableText
                  )}</span>
                </button>
              `;
              })
              .join("") || '<div class="empty">无字段</div>'
          : "";

        return `
        <article class="table-card" data-table="${escapeHtml(table.tableName)}">
          <div class="table-head">
            <button class="table-name" data-action="insert-select" data-table="${escapeHtml(table.tableName)}">${escapeHtml(
              table.tableName
            )}</button>
            <div class="table-meta">${escapeHtml(String(table.rowCount || 0))} 行</div>
            <div class="table-ops">
              <button data-action="toggle-fields" data-table="${escapeHtml(table.tableName)}">${isExpanded ? "收起" : "字段"}</button>
              <button data-action="copy-table" data-table="${escapeHtml(table.tableName)}">复制</button>
              <button data-action="copy-structure" data-table="${escapeHtml(table.tableName)}">复制结构</button>
              <button data-action="drop-table" data-table="${escapeHtml(table.tableName)}" class="danger">删除</button>
            </div>
          </div>
          ${isExpanded ? `<div class="field-list">${columnsHtml}</div>` : ""}
        </article>
      `;
      })
      .join("");
  }

  function renderResultTabs(resultTabs, activeResultId, exportSelectedResultIds = {}) {
    if (!resultTabs.length) {
      return '<div class="empty">运行 SQL 后这里会出现结果标签</div>';
    }

    return resultTabs
      .map(
        (tab) => `
      <button class="result-tab-item ${tab.id === activeResultId ? "active" : ""}" data-action="switch-result" data-result-id="${escapeHtml(
          tab.id
        )}">
        <input type="checkbox" class="export-pick" data-action="toggle-export-result" data-result-id="${escapeHtml(
          tab.id
        )}" ${exportSelectedResultIds[tab.id] ? "checked" : ""} title="勾选用于部分导出" />
        <span class="dot ${escapeHtml(tab.result.status || "idle")}"></span>
        <span class="title">${escapeHtml(tab.title)}</span>
        <span class="close" data-action="close-result" data-result-id="${escapeHtml(tab.id)}">×</span>
      </button>
    `
      )
      .join("");
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function normalizePagination(table, pager) {
    const rows = Array.isArray(table?.rows) ? table.rows : [];
    const totalPreviewRows = rows.length;
    const totalRows = Number(table?.totalRowCount ?? table?.rowCount ?? totalPreviewRows);
    const size = clamp(Number(pager?.pageSize || 50), 10, 500);
    const pages = Math.max(1, Math.ceil(Math.max(1, totalPreviewRows) / size));
    const page = clamp(Number(pager?.page || 1), 1, pages);
    const start = totalPreviewRows ? (page - 1) * size : 0;
    const end = totalPreviewRows ? Math.min(start + size, totalPreviewRows) : 0;
    return {
      page,
      pageSize: size,
      totalPages: pages,
      start,
      end,
      rows: rows.slice(start, end),
      totalPreviewRows,
      totalRows: Number.isFinite(totalRows) ? totalRows : totalPreviewRows,
    };
  }

  function renderResultTable(table, pager) {
    const columns = table?.columns || [];
    const pg = normalizePagination(table, pager);
    const rows = pg.rows || [];
    if (!columns.length) return '<div class="empty">没有可展示的结果表</div>';

    const header = `<th class="row-index">#</th>${columns.map((col) => `<th>${escapeHtml(col)}</th>`).join("")}`;
    const body = rows
      .map(
        (row, idx) =>
          `<tr><td class="row-index">${escapeHtml(String(pg.start + idx + 1))}</td>${columns
            .map((col) => `<td>${escapeHtml(formatCell(row[col]))}</td>`)
            .join("")}</tr>`
      )
      .join("");

    return `
    <div class="table-wrap">
      <table class="result-table">
        <thead><tr>${header}</tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>
  `;
  }

  function renderResultPager(resultId, table, pager) {
    const pg = normalizePagination(table, pager);
    const rangeStart = pg.totalPreviewRows ? pg.start + 1 : 0;
    const disabledPrev = pg.page <= 1 ? "disabled" : "";
    const disabledNext = pg.page >= pg.totalPages ? "disabled" : "";
    const previewText =
      table?.truncated && table?.previewLimit
        ? `（预览 ${escapeHtml(String(pg.totalPreviewRows))} 行）`
        : "";
    return `
      <div class="result-pager">
        <span>当前：${escapeHtml(String(rangeStart))}-${escapeHtml(String(pg.end))}</span>
        <span>总行数：${escapeHtml(String(pg.totalRows))}${previewText}</span>
        <span>页码：${escapeHtml(String(pg.page))}/${escapeHtml(String(pg.totalPages))}</span>
        <button class="btn" data-action="result-page-first" data-result-id="${escapeHtml(resultId)}" ${disabledPrev}>首页</button>
        <button class="btn" data-action="result-page-prev" data-result-id="${escapeHtml(resultId)}" ${disabledPrev}>上一页</button>
        <button class="btn" data-action="result-page-next" data-result-id="${escapeHtml(resultId)}" ${disabledNext}>下一页</button>
        <button class="btn" data-action="result-page-last" data-result-id="${escapeHtml(resultId)}" data-total-pages="${escapeHtml(
          String(pg.totalPages)
        )}" ${disabledNext}>末页</button>
        <label>每页
          <select data-action="result-page-size" data-result-id="${escapeHtml(resultId)}">
            ${[20, 50, 100, 200].map((n) => `<option value="${n}" ${pg.pageSize === n ? "selected" : ""}>${n}</option>`).join("")}
          </select>
          行
        </label>
      </div>
    `;
  }

  function renderResultContent(activeTab, activeResult, allResults = [], exportSelectedResultIds = {}, pager = null) {
    if (!activeResult) {
      return '<div class="empty">暂无结果</div>';
    }

    const status = activeResult.result?.status || "idle";
    const duration = activeResult.result?.duration || 0;
    const output = activeResult.result?.output || "";
    const table = activeResult.result?.table || null;

    if (activeTab === "log") {
      return `<pre class="log">${escapeHtml(output || "暂无日志")}</pre>`;
    }

    if (activeTab === "error") {
      return status === "error"
        ? `<div class="error-box">${escapeHtml(output)}</div>`
        : '<div class="empty">当前没有错误</div>';
    }

    const selectedCount = (allResults || []).filter((item) => exportSelectedResultIds[item.id]).length;
    const totalRows = Number(table?.totalRowCount ?? table?.rowCount ?? 0);
    const previewRows = Number(table?.rowCount ?? 0);
    return `
    <div class="result-summary">
      <span>状态：${escapeHtml(status)}</span>
      <span>耗时：${escapeHtml(String(duration))} ms</span>
      <span>总行数：${escapeHtml(String(totalRows))}</span>
      <span>预览行数：${escapeHtml(String(previewRows))}</span>
      <span>已勾选导出：${escapeHtml(String(selectedCount))}</span>
      <button class="btn" data-action="export-data-current">导出当前数据</button>
      <button class="btn" data-action="export-data-selected">导出部分数据</button>
      <button class="btn" data-action="export-data-all">导出全部数据</button>
    </div>
    ${renderResultPager(activeResult.id, table, pager)}
    ${renderResultTable(table, pager)}
  `;
  }

  function buildSelectSnippet(tableName) {
    return `SELECT *\nFROM ${quoteIdentifierDouble(tableName)}\nLIMIT 200;`;
  }

  NS.ui = {
    renderFlowOptions,
    renderUploadList,
    renderTableList,
    renderResultTabs,
    renderResultContent,
    buildSelectSnippet,
  };
})();
