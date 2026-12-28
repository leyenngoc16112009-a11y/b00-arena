# Task: Xây dựng Phòng Thi V-SAT CBT Hoàn Chỉnh (Import .docx/.pdf/.md/.json + Thang 150→10 + Error Log & Link Lý Thuyết + Đúc Kết Sau Đề & Đẩy Vào Study Planner + Sửa giờ UTC+7)

**Skill kích hoạt:** Sử dụng `ui-ux-pro-max` cho giao diện Phòng Thi V-SAT CBT (Computer-Based Testing), màn hình Báo Cáo Điểm & Đúc Kết Sau Đề, và khối Nhiệm Vụ Vá Lỗ Hổng trong Study Planner.

## Mục tiêu
Biến khu vực làm đề V-SAT thành một vòng lặp khép kín hoàn chỉnh: **Nạp đề đa định dạng → Thi chuẩn máy tính V-SAT (có/không bấm giờ) → Chấm thang 150 & quy đổi thang 10 → Lưu Error Log kèm giải thích 4 tầng + link Lý thuyết → Đúc kết bài học & tự động đẩy kế hoạch vá lỗ hổng vào Study Planner**.

## Yêu cầu thực hiện

### 1. Bộ nạp đề V-SAT đa định dạng (`.docx`, `.pdf`, `.md`, `.json`)
- Cài thư viện `mammoth` để đọc trực tiếp file Word `.docx` ngay trên trình duyệt/server, **giữ nguyên cả ảnh minh họa (base64/blob)** (sơ đồ DNA tái tổ hợp, lưới thức ăn, phả hệ, cấu tạo liposome...) và cấu trúc bảng Đúng/Sai, Ghép nối.
- Nâng cấp modal **Nạp Đề V-SAT** hỗ trợ kéo thả 4 định dạng:
  - **`.docx` (Word):** Dùng `mammoth` trích xuất HTML/Markdown + ảnh đính kèm, sau đó parse rule-based (hoặc gọi Gemini AI chuẩn hóa nếu cần) ra đúng 4 phần chuẩn V-SAT (`tf4`, `mcq4` có `passageGroup` cho cụm câu đọc hiểu chung, `match` 4 trái – 6 phải `a..f`, `short`).
  - **`.pdf`:** Đọc qua Gemini AI (như luồng sẵn có), giữ phân nhóm ngữ liệu chung và chuẩn hóa 4 dạng.
  - **`.md` (Markdown):** Parse trực tiếp hoặc nhờ AI chuẩn hóa sang schema V-SAT.
  - **`.json`:** Import offline 100% không cần mạng, kèm nút copy Prompt chuẩn V-SAT 25 câu.
- **Lưu theo từng Bộ Đề (Exam Set):** Mỗi đề nạp vào được lưu thành 1 bài thi riêng (tên đề, môn Toán/Hóa/Sinh, thời gian mặc định 90p Toán / 60p Hóa & Sinh, danh sách câu hỏi kèm ảnh & đoạn ngữ liệu chung) để làm đi làm lại nhiều lần.

### 2. Giao diện Phòng Thi V-SAT Chuẩn Máy Tính (CBT Interface)
- **Màn hình Cấu hình trước khi vào thi:**
  - Hiển thị thông tin đề (Tên đề, Môn, 25 câu chia 4 phần).
  - **Tùy chọn bấm giờ (toggle rõ ràng):**
    - `Bấm giờ thi thật` (mặc định 60 phút Hóa/Sinh, 90 phút Toán; cho chỉnh tay số phút).
    - `Không bấm giờ (Tự luyện)` (hiện đồng hồ đếm xuôi hoặc ẩn đồng hồ, không tự nộp bài).
- **Giao diện trong phòng thi (2 cột chuẩn V-SAT CBT):**
  - **Header cố định:** Tên đề, môn thi, tiến độ `Đã làm X/25 câu`, Đồng hồ đếm ngược (đổi màu cảnh báo khi < 5 phút) hoặc nhãn `Không bấm giờ`, nút **Nộp bài** (modal xác nhận báo rõ còn bao nhiêu câu chưa làm).
  - **Cột Trái (75–80%) — Khu vực câu hỏi:**
    - **Phần I (Đúng/Sai `tf4`):** Bảng chuẩn 3 cột (`Mệnh đề` | `Đúng` | `Sai`) với nút radio to rõ, render công thức bằng `MathText` và hiển thị ảnh minh họa (click để phóng to).
    - **Phần II (Trắc nghiệm `mcq4` có ngữ liệu chung):** Nếu nhiều câu dùng chung 1 đoạn văn/hình ảnh, giữ khung ngữ liệu + hình cố định bên trái hoặc phía trên để làm các câu liên tiếp không phải cuộn lại.
    - **Phần III (Ghép nối `match`):** 2 cột rõ ràng: Cột trái (1–4) kèm ô chọn nhanh (`a`–`f`) hoặc click-to-pair với Cột phải (`a`–`f`), tô nổi cặp đã ghép để tránh chọn trùng nhầm.
    - **Phần IV (Trả lời ngắn `short`):** Ô nhập đáp án dạng số/chuỗi, tự chuẩn hóa dấu `,` và `.` khi chấm (`0,25` và `0.25` đều đúng).
    - Thanh điều hướng dưới cùng: `← Câu trước` | `🚩 Cắm cờ xem lại` | `Câu tiếp →`.
  - **Cột Phải (20–25%) — Bảng Câu Hỏi (Question Palette):**
    - Chia rõ 4 cụm: Phần I (1–9), Phần II (10–15), Phần III (16–20), Phần IV (21–25).
    - 4 trạng thái màu: Đang xem (viền đậm), Đã trả lời (xanh), Chưa trả lời (xám), Cắm cờ xem lại (vàng/cam). Click nhảy thẳng tới câu đó.

### 3. Chấm điểm Thang 150 & Quy đổi Thang 10 (Khung 2026)
Tạo module `src/utils/vsatScoring.ts`:
- **Tính điểm thô (Thang 150):**
  - `tf4`: đếm số mệnh đề đúng trong 4 ý → `0 ý = 0đ`, `1 ý = 1đ`, `2 ý = 2đ`, `3 ý = 3đ`, `4 ý = 6đ`.
  - `mcq4`: đúng = `6đ`, sai/bỏ trống = `0đ`.
  - `match`: mỗi cặp ghép đúng = `1.5đ` (4/4 cặp = `6đ`).
  - `short`: đúng = `6đ`, sai/bỏ trống = `0đ`.
  - Nếu đề có số câu khác 25, vẫn tính điểm thô thực tế và chuẩn hóa hiển thị tỷ lệ `/ 150`.
- **Quy đổi Thang 10 THPTQG bằng công thức nội suy tuyến tính `y = c + ((x - a) / (b - a)) * (d - c)`** (làm tròn 2 chữ số thập phân) kèm **Thứ hạng phân vị (Top %)** theo bảng 2026:
  - **Toán (`a < x <= b -> c < y <= d`):** `144–150 → 9.5–10` (Top 0.5%), `140.5–144 → 9.5` (Top 1%), `136.5–140.5 → 9–9.5` (Top 2%), `129.5–136.5 → 9` (Top 5%), `122.5–129.5 → 8.5–9` (Top 10%), `113–122.5 → 8.25–8.5` (Top 20%), `105.5–113 → 7.75–8.25` (Top 30%), `98.5–105.5 → 7.5–7.75` (Top 40%), `92.5–98.5 → 7.25–7.5` (Top 50%), `86–92.5 → 6.75–7.25` (Top 60%), `79–86 → 6.25–6.75` (Top 70%), `71.5–79 → 5.75–6.25` (Top 80%), `61–71.5 → 5–5.75` (Top 90%), `0–61 → 0–5` (>90%).
  - **Hóa học:** `140–150 → 9.5–10` (Top 0.5%), `136.5–140 → 9.25–9.5` (Top 1%), `132–136.5 → 9.25` (Top 2%), `125–132 → 8.75–9.25` (Top 5%), `117–125 → 8.5–8.75` (Top 10%), `107–117 → 8–8.5` (Top 20%), `99–107 → 7.75–8` (Top 30%), `92.5–99 → 7.35–7.75` (Top 40%), `86–92.5 → 7–7.35` (Top 50%), `80–86 → 6.6–7` (Top 60%), `73–80 → 6.1–6.6` (Top 70%), `66–73 → 5.5–6.1` (Top 80%), `57–66 → 4.75–5.5` (Top 90%), `0–57 → 0–4.75` (>90%).
  - **Sinh học:** `138–150 → 9.75–10` (Top 0.5%), `135–138 → 9.5–9.75` (Top 1%), `131–135 → 9.25–9.5` (Top 2%), `125–131 → 8.75–9.25` (Top 5%), `118.5–125 → 8.25–8.75` (Top 10%), `109–118.5 → 7.75–8.25` (Top 20%), `102–109 → 7.25–7.75` (Top 30%), `96–102 → 6.85–7.25` (Top 40%), `90.25–96 → 6.5–6.85` (Top 50%), `84–90.25 → 6.1–6.5` (Top 60%), `78–84 → 5.75–6.1` (Top 70%), `71–78 → 5.35–5.75` (Top 80%), `62–71 → 4.75–5.35` (Top 90%), `0–62 → 0–4.75` (>90%).

### 4. Màn hình Kết Quả, Error Log & Deep-Link Lý Thuyết
- **Bảng Tổng Kết:** Hiển thị nổi bật **Điểm V-SAT (`X / 150`)** | **Điểm quy đổi THPTQG (`Y / 10`)** | **Phân vị (`Top Z%`)** | **Thời gian làm bài** + phân tích điểm mất theo 4 phần (đặc biệt cảnh báo câu Đúng/Sai mất oan 3 điểm thưởng vì sai 1/4 ý).
- **Tự động đẩy vào `RetestErrorLogWorkspace`:** Ghi nhận mọi câu sai và câu `tf4`/`match` thiếu điểm (chỉ rõ chính xác ý bị sai) kèm lịch ôn 1–3–7.
- **Giải thích chi tiết 4 tầng & Deep-link Lý thuyết:**
  - Bộ lọc xem lại: `Tất cả` | `Chỉ câu sai / mất điểm` | `Câu cắm cờ`.
  - Dưới mỗi câu sai hiển thị đủ **4 tầng** (Lời giải chi tiết từng mệnh đề/bước tính, Lý thuyết gốc, Hack nhớ nhanh, Cảnh báo bẫy) — nếu chưa có sẵn thì hiện nút **"✨ AI giải chi tiết + Hack nhớ & Bẫy"** và **"✨ Giải hàng loạt tất cả câu sai"**.
  - Tự map chuyên đề/từ khóa của câu sai sang đúng chương trong app và hiện 3 nút hành động:
    - `📖 Ôn lý thuyết & Bẫy tại Cheat Sheet Hub`
    - `🎬 Xem Micro-Video chuyên đề này`
    - `🧠 Ôn sâu Feynman`

### 5. Đúc Kết Sau Đề (Post-Exam Debrief) & Vòng Lặp Đẩy Vào Study Planner
- **Khối "Đúc Kết & Rút Kinh Nghiệm" ngay trên màn hình Kết Quả:**
  - **Chẩn đoán nguyên nhân mất điểm:** Gắn nhanh 1 trong 4 nhãn cho từng câu sai (`Hổng lý thuyết`, `Dính bẫy đề / Đọc ẩu`, `Tính toán nhầm`, `Hết giờ / Đoán bừa`) → hiện thanh thống kê tỷ lệ % nguyên nhân mất điểm.
  - **Top Chuyên Đề Mất Điểm Nhiều Nhất:** Nhóm theo chuyên đề & dạng bài, hiện rõ số điểm bị mất trên thang 150.
  - **Những Điều Cần Rút Ra (Actionable Takeaways):** Nút **"✨ AI Đúc Kết Bài Học Từ Đề Này"** (hoặc tự tổng hợp offline từ `theory_core`/`memory_hack`/`trap_alert`) xuất 3–5 gạch đầu dòng về bẫy vừa dính, công thức cần học lại, chiến thuật thời gian + ô ghi chú cá nhân **"Tự chốt 1 câu nhắc mình cho đề sau"** lưu vào Nhật Ký Đúc Kết & Cheat Sheet (`#RútKinhNghiệm`).
- **Kết nối ngược về Study Planner (`HubDashboardWorkspace.tsx` & `src/data/syllabus.ts`):**
  - Nút **"📌 Đẩy Kế Hoạch Vá Lỗ Hổng Vào Study Planner"**: tự động tạo **Nhiệm Vụ Bù Lỗ Hổng** (gắn tag `Ưu tiên cao · Từ <Tên Đề>`) đẩy thẳng vào **Daily Checklist** hôm nay (kèm link mở Cheat Sheet Blurting & Micro-Video của chương yếu nhất) và lên lịch ôn 1–3–7 chế độ **Che đáp án & Làm lại**.
  - **Dynamic Mastery trên Syllabus:** Tự động cập nhật mức độ vững từng chuyên đề (`Vững` / `Cần ôn lại` / `Báo động đỏ`) theo kết quả làm đề thật, đẩy chương yếu lên đầu lộ trình nước rút VSAT 15/01/2027.
  - **Ngăn "Nhật Ký Đúc Kết Đề":** Xem lại lịch sử tiến bộ điểm thang 150 & thang 10, tổng hợp bài học đã rút ra và nguyên nhân sai hay gặp nhất. Lưu `localStorage` + đồng bộ qua `appsScript.ts`.

### 6. Sửa lỗi múi giờ UTC trong `src/utils/aiCache.ts`
- Sửa `getTodayIsoDate` và `addDaysIsoDate` sang tính theo giờ địa phương Việt Nam (**UTC+7** / local `YYYY-MM-DD`, bỏ `.toISOString().slice(0, 10)`) để lịch ôn 1–3–7 và Study Planner reset chuẩn lúc 00:00 giờ Việt Nam.

### 7. Kiểm tra
- Chạy `npm run lint` và `npm run build` đảm bảo không lỗi TypeScript/Vite.
- Commit với message: `feat: build full V-SAT CBT exam engine, 150-to-10 scoring, post-exam debrief loop into Study Planner, and UTC+7 fix`.
