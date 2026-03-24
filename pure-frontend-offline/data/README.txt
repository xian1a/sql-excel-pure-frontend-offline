数据目录（建议）

把要处理的 Excel/CSV 放到本目录，然后在页面里拖拽/上传。

流程持久化（文件优先）
1) 页面刷新会优先读取：data/workspace.entry.json（no-store，不走浏览器缓存）。
2) 点击页面“保存”按钮：
   - 支持 File System Access API 的浏览器会提示你选择保存文件；
   - 选中一次后，后续可写回同一个 json 文件。
3) 如果浏览器不支持文件写入，会下载 workspace.entry.json；把它放回 data 目录即可。

建议
- 如果你希望多个页面/多次打开都一致，优先使用同一个 workspace.entry.json 文件。
