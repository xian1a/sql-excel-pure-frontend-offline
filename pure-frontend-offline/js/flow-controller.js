(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const storage = NS.storage;
  const renderers = NS.renderers;
  const status = NS.status;
  const dataEngine = NS.dataEngine;

  function findFlow(ctx, flowId = ctx.state.selectedFlowId) {
    return ctx.state.flows.find((flow) => flow.id === flowId) || null;
  }

  function ensureTablesByFlow(ctx) {
    if (!ctx.state.tablesByFlow || typeof ctx.state.tablesByFlow !== "object") {
      ctx.state.tablesByFlow = {};
    }
    return ctx.state.tablesByFlow;
  }

  function cloneSnapshot(snapshot) {
    if (!Array.isArray(snapshot)) return [];
    try {
      return JSON.parse(JSON.stringify(snapshot));
    } catch (_error) {
      return [];
    }
  }

  function syncActiveFlowSql(ctx) {
    const flow = findFlow(ctx);
    if (!flow) return null;
    flow.sql = String(ctx.refs.sqlEditor.value || "");
    flow.updatedAt = new Date().toISOString();
    return flow;
  }

  function buildFlowSnapshot(ctx) {
    const tablesByFlow = {};
    const flowFileRelations = {};
    const activeFlowId = ctx.state.selectedFlowId;
    const activeTables = dataEngine.exportTablesSnapshot();
    const store = ensureTablesByFlow(ctx);

    for (const flow of ctx.state.flows || []) {
      if (!flow?.id) continue;
      const tables = flow.id === activeFlowId ? activeTables : store[flow.id];
      tablesByFlow[flow.id] = cloneSnapshot(tables);
      const tableList = Array.isArray(tablesByFlow[flow.id]) ? tablesByFlow[flow.id] : [];
      flowFileRelations[flow.id] = tableList.map((table) => ({
        tableName: table?.tableName || "",
        source: table?.source || "SQL",
        sheetName: table?.sheetName || "",
        rowCount: Array.isArray(table?.rows) ? table.rows.length : Number(table?.rowCount || 0),
        columns: Array.isArray(table?.columns) ? table.columns : [],
      }));
    }

    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      selectedFlowId: activeFlowId,
      flows: (ctx.state.flows || []).map((flow) => ({
        id: flow.id,
        name: flow.name || "未命名流程.sqlflow",
        sql: flow.sql || "",
        updatedAt: flow.updatedAt || new Date().toISOString(),
      })),
      tablesByFlow,
      flowFileRelations,
    };
  }

  function applyFlowSnapshot(ctx, snapshot) {
    const inputFlows = Array.isArray(snapshot?.flows) ? snapshot.flows : [];
    const flows = inputFlows
      .map((flow) => ({
        id: String(flow?.id || ""),
        name: String(flow?.name || "未命名流程.sqlflow"),
        sql: String(flow?.sql || ""),
        updatedAt: String(flow?.updatedAt || new Date().toISOString()),
      }))
      .filter((flow) => !!flow.id);

    if (!flows.length) {
      throw new Error("入口文件中没有有效流程");
    }

    const incomingTables =
      snapshot?.tablesByFlow && typeof snapshot.tablesByFlow === "object" ? snapshot.tablesByFlow : {};

    ctx.state.flows = flows;
    ctx.state.tablesByFlow = {};
    const store = ensureTablesByFlow(ctx);

    for (const flow of flows) {
      store[flow.id] = cloneSnapshot(incomingTables[flow.id]);
    }

    ctx.state.selectedFlowId = flows.some((flow) => flow.id === snapshot?.selectedFlowId)
      ? snapshot.selectedFlowId
      : flows[0].id;

    const active = findFlow(ctx, ctx.state.selectedFlowId) || flows[0];
    if (active) {
      ctx.state.selectedFlowId = active.id;
      activateFlowData(ctx, active);
    }
    renderers.refreshFlowSelect(ctx);
  }

  function persistFlows(ctx) {
    persistActiveFlowState(ctx);
  }

  function persistActiveFlowTables(ctx) {
    const flow = findFlow(ctx);
    if (!flow) return;
    ensureTablesByFlow(ctx)[flow.id] = dataEngine.exportTablesSnapshot();
    flow.updatedAt = new Date().toISOString();
  }

  function persistActiveFlowState(ctx) {
    const flow = syncActiveFlowSql(ctx);
    if (!flow) return;
    persistActiveFlowTables(ctx);
  }

  function scheduleSaveFlow(ctx) {
    clearTimeout(ctx.saveTimer);
    ctx.saveTimer = window.setTimeout(() => {
      syncActiveFlowSql(ctx);
    }, 250);
  }

  function flushSaveFlow(ctx) {
    clearTimeout(ctx.saveTimer);
    ctx.saveTimer = null;
    persistActiveFlowState(ctx);
  }

  function activateFlowData(ctx, flow) {
    ctx.refs.sqlEditor.value = flow.sql || "";
    const tables = ensureTablesByFlow(ctx)[flow.id] || [];
    ctx.state.tables = dataEngine.loadTablesSnapshot(tables);
    ctx.state.uploads = [];
    ctx.state.results = [];
    ctx.state.exportSelectedResultIds = {};
    ctx.state.activeResultId = "";
    ctx.state.expandedTables = {};
    renderers.renderUploads(ctx);
    renderers.renderTables(ctx);
    renderers.renderResults(ctx);
  }

  function setActiveFlow(ctx, flowId) {
    const target = findFlow(ctx, flowId);
    if (!target) return;

    if (ctx.state.selectedFlowId && ctx.state.selectedFlowId !== target.id) {
      persistActiveFlowState(ctx);
    }

    ctx.state.selectedFlowId = target.id;
    activateFlowData(ctx, target);
    renderers.refreshFlowSelect(ctx);
  }

  function createDefaultUnsavedFlow(ctx) {
    const defaultFlow = storage.createDefaultFlow();
    ctx.state.flows = [defaultFlow];
    ctx.state.selectedFlowId = defaultFlow.id;
    ensureTablesByFlow(ctx)[defaultFlow.id] = [];
    activateFlowData(ctx, defaultFlow);
    renderers.refreshFlowSelect(ctx);
  }

  async function selectWorkspaceDirectory(ctx) {
    const fs = NS.flowFileStorage;
    if (!fs || typeof fs.readWorkspaceEntry !== "function") {
      status.updateStatus(ctx.refs, "当前环境不支持目录选择");
      return false;
    }

    let loaded = null;
    try {
      loaded = await fs.readWorkspaceEntry({ forcePick: true });
    } catch (_error) {
      loaded = null;
    }

    if (loaded && loaded.snapshot && Array.isArray(loaded.snapshot.flows) && loaded.snapshot.flows.length) {
      applyFlowSnapshot(ctx, loaded.snapshot);
      status.updateStatus(ctx.refs, `已加载流程目录：${loaded.dirName || "已选择目录"}`);
      return true;
    }

    if (loaded && loaded.mode === "directory") {
      status.updateStatus(ctx.refs, `已选择目录 ${loaded.dirName}，未发现 workspace.entry.json（可新建后点保存）`);
      return true;
    }

    status.updateStatus(ctx.refs, "未选择流程目录");
    return false;
  }

  async function reloadWorkspaceEntry(ctx) {
    const fs = NS.flowFileStorage;
    if (!fs || typeof fs.readWorkspaceEntry !== "function") {
      status.updateStatus(ctx.refs, "当前环境不支持重新加载");
      return false;
    }

    let loaded = null;
    try {
      loaded = await fs.readWorkspaceEntry({ forcePick: false });
    } catch (_error) {
      loaded = null;
    }

    if (loaded && loaded.snapshot && Array.isArray(loaded.snapshot.flows) && loaded.snapshot.flows.length) {
      applyFlowSnapshot(ctx, loaded.snapshot);
      status.updateStatus(ctx.refs, `已重新加载：${loaded.path}`);
      return true;
    }

    if (loaded && loaded.mode === "directory") {
      status.updateStatus(ctx.refs, `当前目录 ${loaded.dirName} 中没有 workspace.entry.json`);
      return false;
    }

    status.updateStatus(ctx.refs, "未连接流程目录，请先点“选择目录”");
    return false;
  }

  async function initializeFlows(ctx) {
    ctx.state.flows = [];
    ctx.state.selectedFlowId = "";
    ctx.state.tablesByFlow = {};

    const fs = NS.flowFileStorage;
    let loaded = null;
    if (fs && typeof fs.readWorkspaceEntry === "function") {
      try {
        loaded = await fs.readWorkspaceEntry({ forcePick: false });
      } catch (_error) {
        loaded = null;
      }
    }

    if (loaded && loaded.snapshot && Array.isArray(loaded.snapshot.flows) && loaded.snapshot.flows.length) {
      applyFlowSnapshot(ctx, loaded.snapshot);
      status.updateStatus(ctx.refs, `已加载流程目录：${loaded.dirName || "已选择目录"}`);
      return;
    }

    createDefaultUnsavedFlow(ctx);

    if (loaded && loaded.mode === "directory") {
      status.updateStatus(ctx.refs, `已连接目录 ${loaded.dirName}，未发现 workspace.entry.json（新建后点击保存）`);
      return;
    }

    status.updateStatus(ctx.refs, "未连接流程目录，请点“选择目录”后再保存");
  }

  function bindFlowEvents(ctx) {
    ctx.refs.flowSelect.addEventListener("change", (event) => {
      setActiveFlow(ctx, event.target.value);
    });

    ctx.refs.sqlEditor.addEventListener("input", () => {
      scheduleSaveFlow(ctx);
    });

    ctx.refs.newFlowBtn.addEventListener("click", () => {
      const name = window.prompt("新流程名称", `流程_${ctx.state.flows.length + 1}.sqlflow`);
      if (!name) return;
      const flow = storage.newFlow(name.trim());
      ensureTablesByFlow(ctx)[flow.id] = [];
      ctx.state.flows.unshift(flow);
      setActiveFlow(ctx, flow.id);
      status.updateStatus(ctx.refs, "已创建新流程（未保存）");
    });

    ctx.refs.renameFlowBtn.addEventListener("click", () => {
      const flow = findFlow(ctx);
      if (!flow) return;
      const name = window.prompt("重命名流程", flow.name);
      if (!name) return;
      flow.name = name.trim();
      flow.updatedAt = new Date().toISOString();
      renderers.refreshFlowSelect(ctx);
      status.updateStatus(ctx.refs, "流程已重命名（未保存）");
    });

    if (ctx.refs.chooseDirBtn) {
      ctx.refs.chooseDirBtn.addEventListener("click", async () => {
        await selectWorkspaceDirectory(ctx);
      });
    }

    if (ctx.refs.reloadEntryBtn) {
      ctx.refs.reloadEntryBtn.addEventListener("click", async () => {
        await reloadWorkspaceEntry(ctx);
      });
    }

    if (ctx.refs.saveFlowBtn) {
      ctx.refs.saveFlowBtn.addEventListener("click", () => {
        flushSaveFlow(ctx);
        const fs = NS.flowFileStorage;
        if (fs && typeof fs.saveWorkspaceEntryByPicker === "function") {
          fs.saveWorkspaceEntryByPicker(buildFlowSnapshot(ctx))
            .then((info) => {
              if (!info) {
                status.updateStatus(ctx.refs, "流程保存失败，请重试");
                return;
              }
              if (info.mode === "directory") {
                status.updateStatus(ctx.refs, `已保存到：${info.path}`);
              } else if (info.mode === "download") {
                status.updateStatus(ctx.refs, "已导出 workspace.entry.json，请手动放到流程目录");
              } else {
                status.updateStatus(ctx.refs, "流程已保存");
              }
            })
            .catch(() => {
              status.updateStatus(ctx.refs, "流程保存失败，请重试");
            });
          return;
        }
        status.updateStatus(ctx.refs, "当前环境不支持保存");
      });
    }

    ctx.refs.deleteFlowBtn.addEventListener("click", () => {
      if (ctx.state.flows.length <= 1) {
        status.updateStatus(ctx.refs, "至少保留一个流程");
        return;
      }
      const deletingId = ctx.state.selectedFlowId;
      ctx.state.flows = ctx.state.flows.filter((flow) => flow.id !== deletingId);
      delete ensureTablesByFlow(ctx)[deletingId];
      setActiveFlow(ctx, ctx.state.flows[0].id);
      status.updateStatus(ctx.refs, "流程已删除（未保存）");
    });
  }

  NS.flowController = {
    findFlow,
    buildFlowSnapshot,
    applyFlowSnapshot,
    persistFlows,
    persistActiveFlowTables,
    persistActiveFlowState,
    scheduleSaveFlow,
    flushSaveFlow,
    setActiveFlow,
    selectWorkspaceDirectory,
    reloadWorkspaceEntry,
    initializeFlows,
    bindFlowEvents,
  };
})();
