// يكشف للصفحة واجهة صغيرة وآمنة للطباعة الصامتة واختيار الطابعة
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("desktop", {
  isDesktop: true,
  getPrinters: () => ipcRenderer.invoke("desk:printers"),
  print: (opts) => ipcRenderer.invoke("desk:print", opts || {})
});
