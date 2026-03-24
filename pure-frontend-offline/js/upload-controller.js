(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const dataEngine = NS.dataEngine;
  const renderers = NS.renderers;
  const status = NS.status;

  async function handleUploadFiles(ctx, files) {
    const list = Array.from(files || []);
    if (!list.length) return;

    status.updateStatus(ctx.refs, "正在解析文件...");
    for (const file of list) {
      try {
        const parsed = await dataEngine.parseUploadFile(file);
        ctx.state.uploads.unshift(parsed);
        ctx.state.uploads = ctx.state.uploads.slice(0, 12);
      } catch (error) {
        status.updateStatus(ctx.refs, `解析失败: ${error.message}`);
      }
    }
    renderers.renderUploads(ctx);
    status.updateStatus(ctx.refs, "文件解析完成，勾选 sheet 后导入");
  }

  function handleImportUpload(ctx, uploadId) {
    const upload = ctx.state.uploads.find((item) => item.id === uploadId);
    if (!upload) return;

    const optionsBySheet = {};
    for (const sheet of upload.sheets || []) {
      optionsBySheet[sheet.id] = {
        selected: !!sheet.selected,
        tableName: sheet.tableName,
        overwrite: sheet.overwrite !== false,
      };
    }

    const payload = dataEngine.importSheets(upload, optionsBySheet);
    ctx.state.tables = payload.tables;
    ctx.state.uploads = ctx.state.uploads.filter((item) => item.id !== uploadId);
    renderers.renderUploads(ctx);
    renderers.renderTables(ctx);
    NS.flowController.persistActiveFlowTables(ctx);
    status.updateStatus(ctx.refs, `导入完成：${payload.imported.join(", ") || "未导入任何表"}`);
  }

  function bindUploadEvents(ctx) {
    ctx.refs.uploadInput.addEventListener("change", (event) => {
      handleUploadFiles(ctx, event.target.files);
      event.target.value = "";
    });

    ctx.refs.uploadList.addEventListener("click", (event) => {
      const btn = event.target.closest("button[data-action]");
      if (!btn) return;
      const card = event.target.closest("[data-upload-id]");
      const uploadId = card?.dataset?.uploadId;
      if (!uploadId) return;

      const action = btn.dataset.action;
      if (action === "import-upload") {
        try {
          handleImportUpload(ctx, uploadId);
        } catch (error) {
          status.updateStatus(ctx.refs, `导入失败: ${String(error?.message || error)}`);
        }
      } else if (action === "remove-upload") {
        ctx.state.uploads = ctx.state.uploads.filter((item) => item.id !== uploadId);
        renderers.renderUploads(ctx);
        status.updateStatus(ctx.refs, "已移除待导入文件");
      }
    });

    ctx.refs.uploadList.addEventListener("input", (event) => {
      const row = event.target.closest(".sheet-row");
      if (!row) return;
      const upload = ctx.state.uploads.find((item) => item.id === row.dataset.uploadId);
      if (!upload) return;
      const sheet = upload.sheets.find((item) => item.id === row.dataset.sheetId);
      if (!sheet) return;

      if (event.target.dataset.action === "table-name") {
        sheet.tableName = event.target.value;
      }
    });

    ctx.refs.uploadList.addEventListener("change", (event) => {
      const row = event.target.closest(".sheet-row");
      if (!row) return;
      const upload = ctx.state.uploads.find((item) => item.id === row.dataset.uploadId);
      if (!upload) return;
      const sheet = upload.sheets.find((item) => item.id === row.dataset.sheetId);
      if (!sheet) return;

      const action = event.target.dataset.action;
      if (action === "toggle-sheet") {
        sheet.selected = !!event.target.checked;
      } else if (action === "overwrite-sheet") {
        sheet.overwrite = !!event.target.checked;
      }
    });

    window.addEventListener("dragover", (event) => {
      event.preventDefault();
    });

    window.addEventListener("drop", (event) => {
      event.preventDefault();
      if (event.dataTransfer?.files?.length) {
        handleUploadFiles(ctx, event.dataTransfer.files);
      }
    });
  }

  NS.uploadController = { bindUploadEvents };
})();
