(async function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  async function init() {
    const ctx = NS.context.createContext();

    await NS.flowController.initializeFlows(ctx);
    ctx.state.tables = NS.dataEngine.getCatalog();
    NS.renderers.renderUploads(ctx);
    NS.renderers.renderTables(ctx);
    NS.renderers.markActiveSubtab(ctx);
    NS.renderers.renderResults(ctx);

    try {
      await NS.monacoBridge.init(ctx);
      NS.monacoBridge.updateSchema(ctx.state.tables || []);
    } catch (_error) {
      ctx.state.useMonaco = false;
    }

    NS.flowController.bindFlowEvents(ctx);
    NS.sqlController.bindSqlEvents(ctx, NS.flowController.scheduleSaveFlow);
    NS.uploadController.bindUploadEvents(ctx);
    NS.tableController.bindTableEvents(ctx, NS.flowController.scheduleSaveFlow);
    NS.resultController.bindResultEvents(ctx);
    NS.layoutController.bindLayoutEvents(ctx);

    requestAnimationFrame(() => {
      if (NS.monacoBridge && typeof NS.monacoBridge.layout === "function") {
        NS.monacoBridge.layout();
      }
    });

    if (!ctx.state.useMonaco) {
      NS.hintController.bindHintEvents(ctx);
    }

    if ((ctx.refs.statusText?.textContent || "").trim() === "准备就绪") {
      NS.status.updateStatus(ctx.refs, "离线版已就绪，可直接导入 Excel/CSV 并执行 SQL");
    }
  }

  await init();
})();
