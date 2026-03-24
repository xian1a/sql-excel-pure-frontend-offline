(function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  function createContext() {
    const state = {
      flows: [],
      selectedFlowId: "",
      uploads: [],
      tables: [],
      expandedTables: {},
      results: [],
      activeResultId: "",
      activeContentTab: "result",
      exportSelectedResultIds: {},
      resultViewById: {},
      queryCounter: 0,
    };

    const refs = {
      flowSelect: document.getElementById("flowSelect"),
      sqlEditor: document.getElementById("sqlEditor"),
      uploadInput: document.getElementById("uploadInput"),
      uploadList: document.getElementById("uploadList"),
      tableList: document.getElementById("tableList"),
      importSection: document.getElementById("importSection"),
      tableSection: document.getElementById("tableSection"),
      resultTabs: document.getElementById("resultTabs"),
      resultBody: document.getElementById("resultBody"),
      statusText: document.getElementById("statusText"),
      runCurrentBtn: document.getElementById("runCurrentBtn"),
      runAllBtn: document.getElementById("runAllBtn"),
      formatBtn: document.getElementById("formatBtn"),
      clearResultsBtn: document.getElementById("clearResultsBtn"),
      sqlHintBar: document.getElementById("sqlHintBar"),
      newFlowBtn: document.getElementById("newFlowBtn"),
      renameFlowBtn: document.getElementById("renameFlowBtn"),
      chooseDirBtn: document.getElementById("chooseDirBtn"),
      reloadEntryBtn: document.getElementById("reloadEntryBtn"),
      saveFlowBtn: document.getElementById("saveFlowBtn"),
      deleteFlowBtn: document.getElementById("deleteFlowBtn"),
      sqlResultStack: document.getElementById("sqlResultStack"),
      editorShell: document.getElementById("editorShell"),
      resultsPanel: document.getElementById("resultsPanel"),
      sqlResultResizer: document.getElementById("sqlResultResizer"),
      resultTabBtns: Array.from(document.querySelectorAll(".subtab")),
    };

    return { state, refs, saveTimer: null };
  }

  NS.context = { createContext };
})();
