(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const ui = NS.ui;

  function refreshFlowSelect(ctx) {
    ctx.refs.flowSelect.innerHTML = ui.renderFlowOptions(ctx.state.flows, ctx.state.selectedFlowId);
  }

  function renderUploads(ctx) {
    ctx.refs.uploadList.innerHTML = ui.renderUploadList(ctx.state.uploads);
  }

  function renderTables(ctx) {
    ctx.refs.tableList.innerHTML = ui.renderTableList(ctx.state.tables, ctx.state.expandedTables);
    if (NS.monacoBridge && typeof NS.monacoBridge.updateSchema === "function") {
      NS.monacoBridge.updateSchema(ctx.state.tables || []);
    }
    window.dispatchEvent(new Event("xuexue:tables-updated"));
  }

  function renderResults(ctx) {
    ctx.refs.resultTabs.innerHTML = ui.renderResultTabs(
      ctx.state.results,
      ctx.state.activeResultId,
      ctx.state.exportSelectedResultIds
    );
    const active = ctx.state.results.find((item) => item.id === ctx.state.activeResultId) || null;
    if (active && !ctx.state.resultViewById[active.id]) {
      ctx.state.resultViewById[active.id] = { page: 1, pageSize: 50 };
    }
    ctx.refs.resultBody.innerHTML = ui.renderResultContent(
      ctx.state.activeContentTab,
      active,
      ctx.state.results,
      ctx.state.exportSelectedResultIds,
      active ? ctx.state.resultViewById[active.id] : null
    );
  }

  function markActiveSubtab(ctx) {
    for (const button of ctx.refs.resultTabBtns) {
      button.classList.toggle("active", button.dataset.tab === ctx.state.activeContentTab);
    }
  }

  NS.renderers = {
    refreshFlowSelect,
    renderUploads,
    renderTables,
    renderResults,
    markActiveSubtab,
  };
})();
