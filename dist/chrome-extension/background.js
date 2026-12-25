/*
 * 扩展 Service Worker：
 * - 点击工具栏图标：读取当前页面选中的文本（若有），在新标签页打开工具界面；
 * - 注册“选中文本右键菜单”：效果同上。
 * 文本通过 chrome.storage.session 传给新标签页，避免放进 URL 造成超长/编码问题。
 */
const MENU_ID = "my-toolbox-selection";
const PAGE_FILE = "app.html";
const PENDING_KEY = "pendingText";

function registerMenu() {
  // 先清空再创建，避免扩展更新/重载后出现重复菜单项或 id 冲突
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "用我的工具箱处理选中文本",
      contexts: ["selection"]
    });
  });
}

async function setPendingText(text) {
  try {
    if (text && text.trim()) {
      await chrome.storage.session.set({ [PENDING_KEY]: text });
    } else {
      // 没有新选区时清掉旧值，免得下一次打开误带入上次的文本
      await chrome.storage.session.remove(PENDING_KEY);
    }
  } catch {
    // session 存储不可用时仍然打开页面，用户可手动粘贴
  }
}

async function openToolTab() {
  await chrome.tabs.create({ url: chrome.runtime.getURL(PAGE_FILE) });
}

async function readSelectionFromTab(tab) {
  if (!tab || typeof tab.id !== "number" || !chrome.scripting) {
    return "";
  }
  try {
    const injection = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const selection = window.getSelection ? window.getSelection() : null;
        return selection ? selection.toString() : "";
      }
    });
    const first = injection && injection[0];
    return first && typeof first.result === "string" ? first.result : "";
  } catch {
    // chrome:// 页面、Chrome 应用商店等受保护页面不允许注入脚本，按无选区处理
    return "";
  }
}

chrome.action.onClicked.addListener(async (tab) => {
  const selection = await readSelectionFromTab(tab);
  await setPendingText(selection);
  try {
    await openToolTab();
  } catch {
    // 打开标签页失败时无其他可做的补救
  }
});

chrome.runtime.onInstalled.addListener(registerMenu);
chrome.runtime.onStartup.addListener(registerMenu);

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== MENU_ID) {
    return;
  }
  await setPendingText(typeof info.selectionText === "string" ? info.selectionText : "");
  try {
    await openToolTab();
  } catch {
    // 打开标签页失败时无其他可做的补救
  }
});
