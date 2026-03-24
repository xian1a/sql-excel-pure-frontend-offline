(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  let layoutFrame = 0;

  function syncMonacoLayout() {
    if (!NS.monacoBridge || typeof NS.monacoBridge.layout !== "function") return;
    if (layoutFrame) cancelAnimationFrame(layoutFrame);
    layoutFrame = requestAnimationFrame(() => {
      layoutFrame = 0;
      NS.monacoBridge.layout();
    });
  }

  function clampEditorHeight(stackHeight, splitterHeight, value, minEditor, minResult) {
    const maxEditor = Math.max(minEditor, stackHeight - splitterHeight - minResult);
    return Math.min(maxEditor, Math.max(minEditor, value));
  }

  function syncImportPanelHeight(ctx, editorHeight) {
    const importSection = ctx.refs.importSection;
    if (!importSection) return;
    const next = Math.max(130, Math.round(editorHeight || 0));
    importSection.style.height = `${next}px`;
    importSection.style.minHeight = `${next}px`;
    importSection.style.maxHeight = `${next}px`;
    document.documentElement.style.setProperty("--import-panel-height", `${next}px`);
  }

  function applyEditorHeight(ctx, px) {
    const stack = ctx.refs.sqlResultStack;
    const splitter = ctx.refs.sqlResultResizer;
    const editor = ctx.refs.editorShell;
    if (!stack || !splitter || !editor) return;

    const next = clampEditorHeight(stack.clientHeight, splitter.offsetHeight || 10, px, 130, 160);
    const rounded = Math.round(next);
    editor.style.flex = `0 0 ${rounded}px`;
    syncImportPanelHeight(ctx, rounded);
    syncMonacoLayout();
  }

  function bindLayoutEvents(ctx) {
    const stack = ctx.refs.sqlResultStack;
    const splitter = ctx.refs.sqlResultResizer;
    const editor = ctx.refs.editorShell;
    if (!stack || !splitter || !editor) return;

    requestAnimationFrame(() => {
      syncImportPanelHeight(ctx, editor.getBoundingClientRect().height);
      syncMonacoLayout();
    });

    let dragging = false;
    let startY = 0;
    let startHeight = 0;

    const onMove = (event) => {
      if (!dragging) return;
      const delta = event.clientY - startY;
      const next = startHeight + delta;
      applyEditorHeight(ctx, next);
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      document.body.classList.remove("resizing");
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    splitter.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      dragging = true;
      startY = event.clientY;
      startHeight = editor.getBoundingClientRect().height;
      document.body.classList.add("resizing");
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    });

    window.addEventListener("resize", () => {
      applyEditorHeight(ctx, editor.getBoundingClientRect().height);
    });
  }

  NS.layoutController = {
    bindLayoutEvents,
    applyEditorHeight,
  };
})();
