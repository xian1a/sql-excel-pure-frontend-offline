(function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  const memory = {
    flowState: null,
    tablesByFlow: {},
  };

  function createId(prefix) {
    return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function createDefaultFlow() {
    return {
      id: createId("flow"),
      name: "默认流程.sqlflow",
      sql: "-- 在这里写 SQL\\nSELECT 1 AS demo;",
      updatedAt: new Date().toISOString(),
    };
  }

  function clone(value, fallback) {
    try {
      return JSON.parse(JSON.stringify(value));
    } catch (_error) {
      return fallback;
    }
  }

  function loadFlowState() {
    const cached = memory.flowState;
    if (!cached || !Array.isArray(cached.flows) || !cached.flows.length) {
      const flow = createDefaultFlow();
      memory.flowState = { flows: [flow], selectedFlowId: flow.id };
    }
    return clone(memory.flowState, { flows: [createDefaultFlow()], selectedFlowId: "" });
  }

  function hasFlowState() {
    return !!(memory.flowState && Array.isArray(memory.flowState.flows) && memory.flowState.flows.length);
  }

  function saveFlowState({ flows, selectedFlowId }) {
    const compactFlows = (Array.isArray(flows) ? flows : []).map((flow) => ({
      id: String(flow?.id || createId("flow")),
      name: String(flow?.name || "未命名流程.sqlflow"),
      sql: String(flow?.sql || ""),
      updatedAt: String(flow?.updatedAt || new Date().toISOString()),
    }));

    const normalized = compactFlows.length
      ? compactFlows
      : [
          {
            ...createDefaultFlow(),
          },
        ];

    const selected = normalized.some((flow) => flow.id === selectedFlowId) ? selectedFlowId : normalized[0].id;
    memory.flowState = { flows: normalized, selectedFlowId: selected };
  }

  function saveFlowTables(flowId, tablesSnapshot) {
    if (!flowId) return;
    memory.tablesByFlow[String(flowId)] = clone(Array.isArray(tablesSnapshot) ? tablesSnapshot : [], []);
  }

  function loadFlowTables(flowId) {
    if (!flowId) return [];
    return clone(memory.tablesByFlow[String(flowId)] || [], []);
  }

  function removeFlowTables(flowId) {
    if (!flowId) return;
    delete memory.tablesByFlow[String(flowId)];
  }

  function newFlow(name = "新流程.sqlflow") {
    return {
      id: createId("flow"),
      name,
      sql: "-- 在这里写 SQL\\n",
      updatedAt: new Date().toISOString(),
    };
  }

  NS.storage = {
    createDefaultFlow,
    hasFlowState,
    loadFlowState,
    saveFlowState,
    saveFlowTables,
    loadFlowTables,
    removeFlowTables,
    newFlow,
  };
})();
