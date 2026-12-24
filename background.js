// Open the native side panel only when the user clicks ShieldPay in Chrome.
// No background website scanning, tracking, external APIs, or automatic storage.
chrome.sidePanel.setPanelBehavior({openPanelOnActionClick:true}).catch(console.warn);
