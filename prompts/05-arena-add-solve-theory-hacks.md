# Task: Nâng cấp toàn diện Add Đề, Giải Đề, Học Lý Thuyết kèm Hack Nhớ & Bẫy

**Skill kích hoạt:** Sử dụng `ui-ux-pro-max-skill` cho giao diện Phòng Thi & Cheat Sheet Hub.

## Mục tiêu
Biến khu vực **Add đề — Giải đề — Học lý thuyết** thành lõi mạnh nhất của B00 Arena, tối ưu hóa khả năng ghi nhớ sâu (Active Recall) và né bẫy đề thi VSAT/THPTQG.

## Yêu cầu thực hiện

### 1. Nâng cấp khu vực ADD ĐỀ (`ArenaWorkspace.tsx`)
Xây dựng modal/tab **Thêm Đề Thi** trực quan với 3 luồng mượt mà:
- **Luồng A — Nhập PDF / Ảnh đề (AI đọc tự động):** Upload PDF/ảnh (cảnh báo nếu > 15MB), gọi Gemini API trích xuất chuẩn hóa về 4 dạng VSAT (`mcq4`, `tf4`, `match`, `short`), tự động đếm số câu theo từng dạng, cho phép preview & sửa nhanh trước khi lưu vào ngân hàng đề.
- **Luồng B — Nhập JSON Offline:** Chọn file `.json` hoặc dán trực tiếp JSON. Kèm nút **"Copy Prompt chuyển PDF sang JSON chuẩn B00"** (yêu cầu AI xuất đủ trường: `question`, `options`, `answer`, `explanation`, `theory_core`, `memory_hack`, `trap_alert`). Hỗ trợ các alias trường phổ biến để không bị lỗi import.
- **Luồng C — Dán đề văn bản nhanh (Quick Paste):** Dán câu hỏi raw text, AI tự tách câu, nhận diện công thức LaTeX (`MathText`) và gắn nhãn môn/chương.

### 2. Nâng cấp khu vực GIẢI ĐỀ (`ArenaWorkspace.tsx` & `RetestErrorLogWorkspace.tsx`)
- **2 Chế độ làm bài rõ ràng:**
  - **Thi thử bấm giờ (Exam Mode):** Giống giao diện thi máy tính VSAT (bảng điều hướng số câu, cắm cờ xem lại, đồng hồ đếm ngược, nộp bài mới hiện điểm & phân tích).
  - **Luyện tập sâu (Study Mode):** Làm tới đâu mở giải thích tới đó.
- **Quiz Answer Masking (Che đáp án):** Khi xem lại đề đã làm hoặc ôn trong Error Log, bật nút **"Che đáp án & Làm lại"** để ẩn kết quả cũ, ép não tự giải lại.
- **Thẻ Giải Thích 4 Tầng (bắt buộc hiển thị sau mỗi câu):**
  1. **Lời giải chi tiết** (render chuẩn LaTeX qua `MathText`).
  2. **Lý thuyết gốc (Theory Core):** Tóm tắt ngắn nguyên lý/công thức áp dụng cho câu đó.
  3. **Hack nhớ nhanh (Memory Hack):** Mẹo ghi nhớ, câu vần, quy tắc ngón tay hoặc liên tưởng trực quan.
  4. **Cảnh báo Bẫy (Trap Alert):** Chỉ rõ lỗi sai thí sinh hay mắc nhất (nhầm đơn vị, bẫy phủ định, điều kiện phản ứng, trường hợp ngoại lệ).
  - Nếu câu hỏi cũ chưa có `memory_hack` hoặc `trap_alert`, thêm nút **"✨ AI sinh Hack nhớ & Bẫy"** gọi trực tiếp tại chỗ và lưu cache.
  - Thêm nút **"+ Lưu vào Error Log"** và **"+ Xuất Anki (.tsv)"** ngay dưới mỗi câu sai.

### 3. Hợp nhất Lý Thuyết, Hack Nhớ & Bẫy thành `Cheat Sheet Hub`
- Gộp `FormulaWorkspace.tsx`, `FormulaDrawer.tsx` và `MemoryHacksWorkspace.tsx` thành một **Cheat Sheet Hub 3 môn B00** thống nhất:
  - Phân tab Toán / Hóa / Sinh -> lọc theo Chương và Tag (`#CôngThức`, `#HackNhớ`, `#BẫyVSAT`, `#BẫyTHPTQG`).
  - **Chế độ Blurting / Active Recall:** Nút gạt **"Che vế phải / Che từ khóa bẫy"** để tự nhẩm lại, bấm vào từng ô để lật kiểm tra.
  - Giữ lại nút mở nhanh `FormulaDrawer` ngay trong lúc đang giải đề.

## Kiểm tra
- Chạy `npm run build` đảm bảo không lỗi TypeScript.
- Commit với message: `feat: overhaul Add/Solve Exam flow with 4-layer explanations, memory hacks, trap alerts, and Cheat Sheet Hub`.
