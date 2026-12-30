<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/5cecd0be-cd49-4aa5-b0bc-7b8f85f7cdce

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Đồng bộ bộ đề qua Google Apps Script

Bộ đề đã nạp (kèm ảnh), lịch sử làm bài và Knowledge Pack đi theo Cloud Sync `B00_AppSync`.

- Mỗi đề và mỗi ảnh được nén rồi cắt thành mảnh dưới 40.000 ký tự, mỗi mảnh là một dòng riêng trên Sheet với tên tài khoản dạng `<tài khoản>--b00x-...`. Đừng sửa hay xóa các dòng này.
- Bài đang làm dở và lịch sử làm bài nằm ở dòng `<tài khoản>--b00x-prog-0-0`, tự gửi vài giây sau mỗi thao tác (`src/utils/progressSync.ts`).
- App dùng lại hai action `saveSyncData` và `getSyncData`, và tự thử script trước khi ghi đề. Script đang chạy tốt thì không cần làm gì.
- Nếu app báo "Apps Script chưa lưu được đề thi":
  1. Vào **Cài đặt**, bấm **Copy mã nâng cấp Apps Script** (nguồn: `APPS_SCRIPT_CHUNK_SNIPPET` trong `src/utils/appsScript.ts`) và dán vào cuối file script.
  2. Thêm 2 dòng sau vào đầu hàm `doPost(e)` có sẵn:
     ```js
     var b00Chunk = handleB00Chunk_(e);
     if (b00Chunk) return b00Chunk;
     ```
  3. **Deploy > Manage deployments > Edit > New version > Deploy**. URL `/exec` giữ nguyên.

## Ghi sổ lỗi vào sheet Error_Log

App gửi action `logError` với 9 trường ứng với cột A đến I: `timestamp`, `examType`, `subject`, `topic`, `questionType`, `question`, `userAnswer`, `correctAnswer`, `reason`.

Nếu sheet chỉ có cột Timestamp, vào **Cài đặt**, bấm **Copy mã ghi Error_Log** (nguồn: `APPS_SCRIPT_ERROR_LOG_SNIPPET` trong `src/utils/appsScript.ts`) rồi làm theo 3 bước ở đầu đoạn mã.
