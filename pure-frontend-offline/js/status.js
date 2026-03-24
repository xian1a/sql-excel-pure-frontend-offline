(function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  function updateStatus(refs, text) {
    refs.statusText.textContent = text || "准备就绪";
  }

  NS.status = { updateStatus };
})();
