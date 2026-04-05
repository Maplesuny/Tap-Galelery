# Tap Gallery Prototype

這是一個用 React + NestJS 製作的 Tap Gallery 風格網頁遊戲原型。

目前功能：
- 上傳自己的圖片
- 使用 p5.js 進行圖片縮放與像素採樣
- 將採樣結果轉成可點擊的互動格子
- 依照目標顏色逐步揭露圖片
- NestJS 提供遊戲設定 API

## 專案結構

- `frontend/`: React + Vite 前端
- `backend/`: NestJS 後端 API

## 啟動方式

1. 安裝前端依賴：`cd frontend && pnpm install`
2. 安裝後端依賴：`cd backend && pnpm install`
3. 啟動後端：`pnpm --dir backend start:dev`
4. 啟動前端：`pnpm --dir frontend dev`

預設前端會呼叫 `http://localhost:3000/api/game/config`。

## 補充

- 根目錄已配置為 pnpm workspace，可直接使用 `pnpm run dev:frontend` 與 `pnpm run dev:backend`。
