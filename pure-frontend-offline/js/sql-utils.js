(function () {
  const NS = (window.Xuexue = window.Xuexue || {});
  const FORMAT_KEYWORDS = [
    "SELECT",
    "FROM",
    "WHERE",
    "GROUP BY",
    "ORDER BY",
    "HAVING",
    "LIMIT",
    "JOIN",
    "LEFT JOIN",
    "RIGHT JOIN",
    "INNER JOIN",
    "FULL JOIN",
    "ON",
    "UNION",
    "INSERT INTO",
    "UPDATE",
    "DELETE",
    "CREATE TABLE",
    "CREATE VIEW",
    "DROP TABLE",
    "ALTER TABLE",
    "WITH",
    "AS",
    "CASE",
    "WHEN",
    "THEN",
    "ELSE",
    "END",
  ];

  function splitSqlStatements(sqlText) {
    const text = String(sqlText || "");
    const out = [];
    let current = "";
    let inSingle = false;
    let inDouble = false;
    let inBacktick = false;

    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      const prev = text[i - 1];

      if (ch === "'" && !inDouble && !inBacktick && prev !== "\\") {
        inSingle = !inSingle;
        current += ch;
        continue;
      }
      if (ch === '"' && !inSingle && !inBacktick && prev !== "\\") {
        inDouble = !inDouble;
        current += ch;
        continue;
      }
      if (ch === "`" && !inSingle && !inDouble && prev !== "\\") {
        inBacktick = !inBacktick;
        current += ch;
        continue;
      }

      if (ch === ";" && !inSingle && !inDouble && !inBacktick) {
        const trimmed = current.trim();
        if (trimmed) out.push(trimmed);
        current = "";
        continue;
      }

      current += ch;
    }

    const tail = current.trim();
    if (tail) out.push(tail);
    return out;
  }

  function formatSqlText(sql) {
    const source = String(sql || "").trim();
    if (!source) return "";

    const formatter = window.sqlFormatter;
    if (formatter && typeof formatter.format === "function") {
      const options = {
        keywordCase: "upper",
        tabWidth: 2,
        useTabs: false,
        linesBetweenQueries: 1,
        denseOperators: false,
      };
      for (const language of ["postgresql", "sqlite", "sql"]) {
        try {
          return formatter.format(source, { language, ...options }).trim();
        } catch (_error) {
          // try next language
        }
      }
    }

    let next = source.replace(/\s+/g, " ");
    for (const keyword of FORMAT_KEYWORDS.sort((a, b) => b.length - a.length)) {
      const escaped = keyword.replace(/\s+/g, "\\s+");
      const regex = new RegExp(`\\b${escaped}\\b`, "gi");
      next = next.replace(regex, `\n${keyword}`);
    }
    return next.replace(/\n+/g, "\n").trim();
  }

  function sanitizeTableName(name, fallback = "table") {
    const raw = String(name || "").trim();
    if (!raw) return fallback;

    const normalized = raw
      .replace(/\.[^./\\]+$/g, "")
      .replace(/[^\p{L}\p{N}_]+/gu, "_")
      .replace(/_+/g, "_")
      .replace(/^_+|_+$/g, "");

    if (!normalized) return fallback;
    if (/^[0-9]/.test(normalized)) return `t_${normalized}`;
    return normalized;
  }

  function quoteIdentifier(name) {
    return `[${String(name || "").replace(/]/g, "]]")}]`;
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatCell(value) {
    if (value === null || value === undefined) return "NULL";
    if (typeof value === "object") return JSON.stringify(value);
    return String(value);
  }

  function nowLabel() {
    return new Date().toLocaleTimeString();
  }

  NS.sqlUtils = {
    splitSqlStatements,
    formatSqlText,
    sanitizeTableName,
    quoteIdentifier,
    escapeHtml,
    formatCell,
    nowLabel,
  };
})();
