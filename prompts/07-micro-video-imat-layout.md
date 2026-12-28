# Task: Nâng cấp Micro-Video giống chuẩn IMAT Arena (Khung video lớn + Tìm video Anh/Việt tự động)

**Skill kích hoạt:** Sử dụng `ui-ux-pro-max` để thiết kế lại layout của `MicroVideoWorkspace.tsx`.

## Vấn đề hiện tại
- Khung video `16:9` đang bị bóp quá nhỏ vì chia đôi 50/50 với cột `Note 5 Tầng` trong khi Sidebar trái vẫn mở, và có thanh cuộn dọc lồng bên trong gây chật chội.
- Các chuyên đề mặc định đang trống video ("Chưa gắn video bài giảng") và việc tìm video chưa hỗ trợ mượt cả nguồn tiếng Anh lẫn tiếng Việt như bên IMAT Arena.

## Yêu cầu thực hiện

### 1. Sửa Layout cho khung video to, thoáng giống IMAT Arena (`src/components/MicroVideoWorkspace.tsx`)
- **Mở rộng diện tích trình phát video:**
  - Chuyển bố cục mặc định sang **Theater Mode (Video rộng ở trên hoặc tỷ lệ 65% Video / 35% Note)** trên màn hình Laptop/Desktop; thêm nút chuyển nhanh giữa **Chế độ Rạp hát (Video full-width 16:9 ở trên, Note 5 Tầng ở dưới)** và **Chế độ Chia đôi (65/35)**.
  - Khi đang xem ở Chế độ Rạp hát, hỗ trợ nút thu gọn Sidebar trái để khung video `16:9` hiển thị to, rõ chữ và công thức (`aspect-video w-full`, không bị bóp bởi scroll container lồng nhau).
  - Bỏ thanh cuộn dọc lồng thừa ở cột video; thu gọn thanh danh sách chuyên đề phía trên (1 dòng gọn hoặc bộ lọc dropdown/pills) để không chiếm chiều cao màn hình.
  - Giữ nút chuyển `16:9` (YouTube ngang) và `9:16` (YouTube Shorts / Instagram Reels — căn giữa đẹp mắt, không bị méo).

### 2. Nâng cấp tìm kiếm & gợi ý video Song ngữ Anh – Việt (`src/utils/youtubeHelper.ts`, `src/data/microVideosData.ts`)
- **Hỗ trợ tìm cả Tiếng Việt & Tiếng Anh:**
  - Thêm bộ lọc ngôn ngữ ngay cạnh nút **"Tự tìm video"**: `Tất cả (Anh + Việt)` | `Tiếng Việt (B00/VSAT)` | `English (Visual/Sim)`.
  - Tự động sinh từ khóa tìm kiếm thông minh cho từng chuyên đề:
    - **English:** ưu tiên các kênh trực quan chất lượng cao như *Cognito*, *The Organic Chemistry Tutor*, *Professor Dave Explains*, *Amoeba Sisters*, *3Blue1Brown*, *Khan Academy* (ví dụ bài Pin Galvani Zn-Cu tự tìm `"Galvanic cell Zn Cu salt bridge Organic Chemistry Tutor OR Professor Dave"`).
    - **Tiếng Việt:** tìm đúng tên chuyên đề + `"Hóa 12"` / `"Toán 12"` / `"Sinh 12"` / `"luyện thi THPTQG VSAT"`.
- **Trải nghiệm chọn & phát video mượt như IMAT Arena:**
  - Khi bấm **"Tự tìm video"**, hiển thị danh sách 4–6 kết quả YouTube (thumbnail, tiêu đề, tên kênh, thời lượng) qua YouTube Data API v3 (hoặc fallback sang danh sách link/embed gợi ý nếu chưa cấu hình YouTube API key) để bấm 1 click là phát ngay và tự lưu vào chuyên đề đó.
  - Bổ sung sẵn từ khóa tiếng Anh (`enQuery`) và tiếng Việt (`viQuery`) chuẩn cho toàn bộ chuyên đề trong `src/data/microVideosData.ts` (và gắn sẵn video mẫu uy tín cho các chuyên đề trọng tâm nếu có ID xác thực, không để trống trơn).
  - Giữ nguyên tính năng dán link YouTube / YouTube Shorts / Instagram Reels thủ công và đồng bộ danh sách video đã gắn qua `localStorage` + `appsScript.ts`.

### 3. Kiểm tra
- Chạy `npm run lint` và `npm run build` đảm bảo sạch lỗi.
- Commit với message: `feat: redesign Micro-Video workspace with IMAT theater layout and bilingual EN/VI video search`.
