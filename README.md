# NEON RUMBLE 線上連線版（Render 免費測試部署）

## 最簡單的上線方式
這個專案需要 Node.js 伺服器，不能只把 `index.html` 當靜態網頁開啟。

### A. 把專案放到 GitHub（手機也可用瀏覽器）
1. 登入或註冊 GitHub。
2. 建立一個新的 Repository，例如 `neon-rumble-online`。
3. 將本資料夾內的所有檔案與 `render.yaml` 上傳到 Repository 根目錄。
   - 必須包含：`index.html`、`server.js`、`package.json`、`render.yaml`。
   - 不要只上傳 `index.html`。

### B. 在 Render 建立免費伺服器
1. 登入 Render。
2. 選擇 **New → Blueprint**，連結剛才的 GitHub Repository。
3. Render 會讀取 `render.yaml`，確認建立 `neon-rumble-online` Web Service，方案選 Free。
4. 等待部署完成，Render 會提供 `https://....onrender.com` 網址。
5. 兩位玩家都開啟這個網址，房主建立房間，朋友輸入房間代碼加入。

## 本機測試
需要 Node.js 18 或更新版本，在專案資料夾執行：
```bash
npm install
npm start
```
然後開啟 `http://localhost:3000`。

## 免費方案注意事項
Render 免費 Web Service 閒置 15 分鐘後可能休眠；下次連線喚醒通常需要約一分鐘。免費方案適合測試，不保證 24 小時常駐。

## 遊玩方式
- 房主按「建立線上房間」，把房間代碼傳給朋友。
- 朋友按「加入房間」並輸入代碼。
- 房主選角後開始對戰。
- 房主使用 1P，加入者使用 2P。

## 版本說明
目前是即時輸入中繼原型：兩端各自執行遊戲模擬，透過 Socket.IO 同步玩家操作。不同裝置效能、網路延遲或隨機效果可能造成短暫差異；尚非正式競技級伺服器權威架構。
