(function () {
  const NS = (window.Xuexue = window.Xuexue || {});

  NS.sqlGuideData = {
    updatedAt: "2026-03-24",
    tabs: {
      path: [
        {
          title: "30 分钟入门路线（先会查，再会改）",
          summary:
            "先学 SELECT / WHERE / ORDER BY / GROUP BY，再学 JOIN，最后学 CREATE TABLE AS。这个顺序最适合用 SQL 处理 Excel。",
          tags: ["推荐顺序", "新手友好", "实战导向"],
          sourceName: "DuckDB SQL Introduction",
          sourceUrl: "https://duckdb.org/docs/stable/sql/introduction",
        },
        {
          title: "交互式练习（边做边学）",
          summary:
            "SQLBolt 用小题目驱动学习，适合先建立语感：筛选、排序、聚合、连接。",
          tags: ["可交互", "练习题", "上手快"],
          sourceName: "SQLBolt",
          sourceUrl: "https://sqlbolt.com/",
        },
        {
          title: "语法字典（查漏补缺）",
          summary:
            "W3Schools 适合当语法词典，忘记用法时快速查关键字和示例。",
          tags: ["速查", "语法字典", "示例多"],
          sourceName: "W3Schools SQL Tutorial",
          sourceUrl: "https://www.w3schools.com/sql/",
        },
      ],
      syntax: [
        {
          title: "SELECT + WHERE（先筛选再看结果）",
          summary: "从表里取列，并且按条件过滤行。",
          code: "SELECT 客户代码, 金额\nFROM 订单表\nWHERE 金额 > 1000;",
          tags: ["查询", "筛选"],
        },
        {
          title: "GROUP BY + 聚合（做汇总统计）",
          summary: "按维度分组后，计算 COUNT/SUM/AVG。",
          code: "SELECT 区域, COUNT(*) AS 单数, SUM(金额) AS 总金额\nFROM 订单表\nGROUP BY 区域\nORDER BY 总金额 DESC;",
          tags: ["分组", "统计"],
        },
        {
          title: "JOIN（把两张 Excel 表拼起来）",
          summary: "按键值匹配两张表，用于补字段、做关联分析。",
          code: "SELECT a.ORD_NO_1, a.DLR_CODE_1, b.DLR_CODE\nFROM a\nLEFT JOIN b\n  ON a.ORD_NO_1 = b.ORD_NO\nWHERE a.DLR_CODE_1 = b.DLR_CODE;",
          tags: ["关联", "补字段"],
        },
        {
          title: "CASE WHEN（把 Excel 的 IF/VLOOKUP 思路转成 SQL）",
          summary: "做条件分支、映射规则、标签分类。",
          code: "SELECT\n  订单号,\n  CASE WHEN 金额 >= 5000 THEN '大单' ELSE '普通' END AS 订单等级\nFROM 订单表;",
          tags: ["条件判断", "规则映射"],
        },
        {
          title: "CREATE OR REPLACE TABLE（覆盖重建表）",
          summary: "当你需要直接覆盖同名结果表时最实用。",
          code: "CREATE OR REPLACE TABLE 结果表 AS\nSELECT *\nFROM 原始表\nWHERE 金额 > 0;",
          tags: ["建表", "覆盖"],
        },
      ],
      excel: [
        {
          title: "CSV 直接读成查询表",
          summary: "DuckDB 可直接查询 CSV，不必先导入数据库。",
          code: "SELECT *\nFROM read_csv_auto('D:/data/orders.csv');",
          sourceName: "DuckDB CSV Import",
          sourceUrl: "https://duckdb.org/docs/stable/data/csv/overview",
          tags: ["CSV", "即读即查"],
        },
        {
          title: "Excel 读取（按 sheet）",
          summary: "安装并加载 excel 扩展后，可按 sheet 读取 xlsx。",
          code: "INSTALL excel;\nLOAD excel;\nSELECT *\nFROM read_xlsx('D:/data/book.xlsx', sheet='Sheet1');",
          sourceName: "DuckDB Excel Extension",
          sourceUrl: "https://duckdb.org/docs/stable/core_extensions/excel.html",
          tags: ["Excel", "Sheet"],
        },
        {
          title: "把查询结果存成新表（流程化复用）",
          summary: "每次跑完 SQL，把结果固化成表，方便后续继续 JOIN。",
          code: "CREATE TABLE 明细清洗后 AS\nSELECT *\nFROM read_xlsx('D:/data/book.xlsx', sheet='明细')\nWHERE 客户代码 IS NOT NULL;",
          sourceName: "DuckDB CREATE TABLE",
          sourceUrl: "https://duckdb.org/docs/stable/sql/statements/create_table",
          tags: ["流程化", "持久化"],
        },
      ],
    },
  };
})();
