// Chrome chỉ cho chụp trang đang mở khi người dùng bấm biểu tượng ShieldPay trên trang đó.
// Nếu để Chrome tự mở thanh bên (openPanelOnActionClick) thì quyền này không được cấp.
// Không đọc trang, không theo dõi, không chạy ngầm.
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(console.warn);

chrome.action.onClicked.addListener(tab => {
  chrome.sidePanel.open({ windowId: tab.windowId }).catch(console.warn);
});
