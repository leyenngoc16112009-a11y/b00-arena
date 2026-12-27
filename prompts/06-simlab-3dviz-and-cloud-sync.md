# Task: Nâng cấp Phòng Lab 3D/Sim (`3dviz-pro-max`) & Sửa triệt để Sync PDF/Books đa thiết bị

**Skill kích hoạt:** Sử dụng `3dviz-pro-max` cho phần nâng cấp mô phỏng.

## Mục tiêu
1. Nâng cấp `SimLabWorkspace.tsx` chuẩn hóa 7 mô phỏng cũ và bổ sung 3 mô phỏng trực quan trọng tâm cho B00.
2. Khắc phục dứt điểm lỗi đồng bộ PDF/Interactive Books giữa Laptop và iPad.

## Yêu cầu thực hiện
1. **Nâng cấp SimLab (`src/components/sims/` & `SimLabWorkspace.tsx`):**
   - Đồng bộ thanh điều khiển (slider, nút Reset, khung **"Bẫy đề thi liên quan"**) cho 7 sim sẵn có (`BioMolecularSim`, `BioPhysioSim`, `ChemElectroSim`, `ChemLeChatelierSim`, `ChemTitrationSim`, `MathBayesSim`, `MathCubicSim`).
   - Dùng `3dviz-pro-max` tạo thêm 3 mô phỏng mới:
     - `MathOxyz3DSim.tsx`: Hình học không gian Oxyz xoay 3D (mặt phẳng, đường thẳng, mặt cầu, khoảng cách & góc).
     - `ChemVseprElectroSim.tsx`: Hình học phân tử VSEPR & trực quan hóa chiều dòng electron/ion trong Pin điện hóa – Điện phân.
     - `BioMutationSim.tsx`: Tương tác sửa trực tiếp bộ ba mã hóa trên mạch gốc DNA/mRNA và xem ngay hậu quả đột biến điểm (đồng nghĩa, sai nghĩa, vô nghĩa, dịch khung).
2. **Sửa lỗi Cloud Sync PDF / Books (`pdfStorage.ts`, `PdfCanvasReader.tsx`, `DriveLibraryWorkspace.tsx`, `appsScript.ts`):**
   - Tách hoàn toàn **file binary PDF** (chỉ lưu ở IndexedDB cục bộ hoặc tải qua Google Drive File ID) khỏi **Metadata học tập** (trang đang đọc, bookmark, highlight, ghi chú, tiến độ).
   - Khi đồng bộ lên Apps Script, chỉ gửi/nhận JSON Metadata nhẹ. Khi mở trên thiết bị khác, hiển thị ngay danh sách sách & tiến độ; nếu máy chưa có file PDF cục bộ thì hiện nút **"Tải PDF từ Drive"** (lazy-fetch theo Drive ID) thay vì báo lỗi hỏng sync.
   - Thêm chỉ báo trạng thái sync rõ ràng (Đã đồng bộ / Đang đồng bộ / Lỗi + nút Force Sync) trên thanh Header.
3. Chạy `npm run build` xác nhận build sạch.
4. Commit với message: `feat: add 3dviz B00 simulations and fix cross-device PDF metadata cloud sync`.
