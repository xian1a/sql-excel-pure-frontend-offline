(function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  function escapeHtml(input) {
    return String(input || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/\"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderTags(tags) {
    return (tags || []).map((tag) => `<span class=\"guide-tag\">${escapeHtml(tag)}</span>`).join("");
  }

  function renderCard(item) {
    const codeBlock = item.code ? `<pre class=\"guide-code\">${escapeHtml(item.code)}</pre>` : "";
    const sourceLink = item.sourceUrl
      ? `<a class=\"guide-link\" href=\"${escapeHtml(item.sourceUrl)}\" target=\"_blank\" rel=\"noopener noreferrer\">来源：${escapeHtml(item.sourceName || item.sourceUrl)}</a>`
      : "";

    return [
      '<article class="guide-card">',
      `<h4>${escapeHtml(item.title)}</h4>`,
      `<p>${escapeHtml(item.summary)}</p>`,
      `<div class="guide-meta">${renderTags(item.tags)}</div>`,
      codeBlock,
      sourceLink,
      "</article>",
    ].join("");
  }

  function initSqlGuideModal() {
    const modal = document.getElementById("sqlGuideModal");
    const openBtn = document.getElementById("openSqlGuideBtn");
    const body = document.getElementById("sqlGuideBody");
    const updatedAt = document.getElementById("guideUpdatedAt");
    if (!modal || !openBtn || !body) return;

    const data = NS.sqlGuideData || { tabs: {} };
    let activeTab = "path";

    function render() {
      const items = (data.tabs && data.tabs[activeTab]) || [];
      if (!items.length) {
        body.innerHTML = '<div class="guide-card"><p>暂时没有教程内容。</p></div>';
      } else {
        body.innerHTML = items.map(renderCard).join("");
      }
      document.querySelectorAll(".guide-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.guideTab === activeTab);
      });
      if (updatedAt) {
        updatedAt.textContent = `本地教程整理时间：${data.updatedAt || "未知"}`;
      }
    }

    function openModal() {
      modal.classList.add("open");
      modal.setAttribute("aria-hidden", "false");
      render();
    }

    function closeModal() {
      modal.classList.remove("open");
      modal.setAttribute("aria-hidden", "true");
    }

    openBtn.addEventListener("click", openModal);

    modal.addEventListener("click", (event) => {
      const closer = event.target.closest("[data-action='close-guide']");
      if (closer) {
        closeModal();
        return;
      }
      const tab = event.target.closest(".guide-tab");
      if (tab && tab.dataset.guideTab) {
        activeTab = tab.dataset.guideTab;
        render();
      }
    });

    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && modal.classList.contains("open")) {
        closeModal();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initSqlGuideModal);
  } else {
    initSqlGuideModal();
  }
})();
