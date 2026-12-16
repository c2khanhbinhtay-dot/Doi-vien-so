# ĐỘI VIÊN SỐ – Hệ thống quản lý công tác Đội và thi đua
**TRƯỜNG THCS 1 ĐÁ BẠC – LIÊN ĐỘI TRƯỜNG THCS 1 ĐÁ BẠC**

Một mã nguồn chạy trên 3 nền tảng: **Web/PWA** (cài lên Android từ Chrome), **Android APK** (Capacitor) và **Windows .exe** (Electron).

## 1. Cấu trúc thư mục
| Thư mục | Nội dung |
|---|---|
| `web/` | Ứng dụng React + TypeScript + Tailwind (toàn bộ giao diện và nghiệp vụ) |
| `web/src/data/criteria.ts` | **Danh mục 38 tiêu chí** theo Quy chế 2025–2026 và Quy định sổ TDTH (nguồn duy nhất) |
| `web/src/lib/scoring.ts` | Công thức tính điểm; kiểm thử ở `scoring.test.ts` (TC01–TC07 + công thức tổng) |
| `web/android/` | Dự án Android Studio (Capacitor) để đóng file APK |
| `desktop/` | Đóng gói Windows (Electron + NSIS), chạy `./build-win.sh` |
| `supabase/supabase_setup.sql` | Bảng, phân quyền RLS, trigger tính điểm phía máy chủ, khóa tuần, nhật ký, dữ liệu tiêu chí |

## 2. Công thức đã chốt với nhà trường
- **Điểm tuần** = 100 − Σ điểm trừ nề nếp **đã xác nhận** + TDTH tuần × 10
- **TDTH tuần** = Σ điểm các tiết đã chấm ÷ số tiết đã chấm (không lấy trung bình của trung bình ngày)
- **Điểm tháng** = trung bình cộng điểm các tuần (tuần thuộc tháng theo ngày thứ Hai)
- Đồng điểm (làm tròn 2 chữ số) → **đồng hạng** (1, 1, 3…). **Không áp dụng điểm sàn.**
- Tiết chưa chấm: lưu 0, không tính mẫu số. Tiết chấm 0: tính. Tiết hủy/không tổ chức: không tính.
- Vi phạm “Đã gửi” hoặc “Có giải trình” chưa được tính cho đến khi Tổng phụ trách xác nhận.
- Điểm nền (100) cấu hình được trong *Quản trị › Cấu hình điểm*, có ngày hiệu lực.

## 3. Cài đặt máy chủ Supabase (dùng chung nhiều máy)
1. Tạo project tại supabase.com (vùng Singapore).
2. **SQL Editor** → dán toàn bộ `supabase/supabase_setup.sql` → **Run**.
3. **Authentication › Sign In / Providers › Email**: tắt **Confirm email** (đăng nhập bằng tên đăng nhập, không dùng email thật).
4. Mở app → **Máy chủ** → dán *Project URL* và khóa *anon public* → **Lưu & kết nối**. (Không bao giờ dùng khóa service_role trong app.)
5. **Người đăng ký đầu tiên tự động là Admin (Tổng phụ trách Đội).** Người sau đăng ký → Admin duyệt và phân vai trò, phân lớp trong *Quản trị › Tài khoản*.
6. Admin nhập: lớp & học sinh, thời khóa biểu, kiểm tra năm học/tuần (đã tạo sẵn 2026–2027 từ 07/9/2026).

Có thể đặt sẵn máy chủ khi đóng gói: tạo `web/.env` với `VITE_SUPABASE_URL=...` và `VITE_SUPABASE_ANON_KEY=...` rồi build lại.

## 4. Đóng gói
- **Web/PWA**: `cd web && npm install && npm run build` → đưa thư mục `dist/` lên hosting HTTPS (Netlify, Vercel, Cloudflare Pages…). Trên Android mở bằng Chrome → menu ⋮ → *Thêm vào màn hình chính*.
- **APK Android**: cài Android Studio → `cd web && npm run build && npx cap sync android` → mở thư mục `web/android` bằng Android Studio → *Build › Build APK(s)*. (Cần Node ≥ 24 cho Capacitor CLI.)
- **Windows**: `cd desktop && npm install && ./build-win.sh` (Linux) – ra `DoiVienSo-Setup-1.0.0.exe` và bản chạy ngay dạng zip.

## 5. Vai trò và quyền (khớp ma trận mục B.3)
| Vai trò | Được làm |
|---|---|
| Admin (Tổng phụ trách) | Toàn quyền: tài khoản, tiêu chí, TKB, duyệt vi phạm, xử lý giải trình, khóa tuần, phê duyệt nhận xét, nhật ký |
| Liên đội trưởng | Xem toàn trường, soạn/sửa dự thảo nhận xét tuần, kế hoạch (không được phê duyệt) |
| GVCN | Lớp được phân công: xem điểm, vi phạm, tiết học; gửi giải trình; đề nghị chấm lại tiết |
| GVBM | Tiết dạy theo TKB: chấm 0–10, ưu/khuyết điểm, ghi lỗi học sinh vào sổ TDTH (không tự trừ điểm) |
| Cờ đỏ | Lớp/ca được giao: ghi vi phạm kèm ảnh, xem lịch sử, xóa bản ghi của mình khi chưa duyệt |
| Ban cán sự | Lớp mình: tự báo cáo (tách riêng điểm chính thức), xem thành tích, giải trình |

Quyền được kiểm tra 2 lớp: giao diện và **Row Level Security** trên máy chủ. Điểm trừ được **máy chủ tính lại** từ tiêu chí (không tin số gửi lên); dữ liệu tuần đã khóa không sửa/xóa được.

## 6. Các điểm đã được nhà trường xác nhận (14/12/2026)
1. Tên đơn vị dùng: **TRƯỜNG THCS 1 ĐÁ BẠC / LIÊN ĐỘI TRƯỜNG THCS 1 ĐÁ BẠC**.
2. Kiếng dơ (0,25 điểm): tính **theo buổi**.
3. Mục III.6: **không bỏ áo vào trong quần, không đeo khăn quàng, thẻ học sinh** – 1 điểm/HS/lần.
4. Mục VI (lỗi ý thức trong tiết): GVBM chỉ ghi sổ để phối hợp, **không** tự động trừ thi đua.
5. 19 lớp năm học 2026–2027: 6A–6E, 7A–7E, 8A–8D, 9A–9E (đã có trong SQL và bản dùng thử).

Huy hiệu Đội: `web/public/brand/huy-hieu-doi.png` (cắt từ ảnh nhà trường gửi 14/12/2026, độ phân giải thấp – nên thay bằng file chuẩn khi có, giữ nguyên tên file). Máy chủ: đã gắn sẵn trong `web/.env.production`. Còn chờ: khóa dịch vụ AI (nếu dùng). Giáo viên, học sinh trong bản dùng thử là dữ liệu giả.

## 7. Cập nhật 1.2 (14/12/2026)
- **Nhập Excel** (Quản trị › Nhập Excel): tải mẫu trống hoặc mẫu kèm dữ liệu hiện có; các trang Lớp, Học sinh, Phân công, TKB, Môn học, Tiêu chí. App kiểm tra từng dòng, bỏ qua dòng lỗi, báo cảnh báo (vd GV dạy 2 lớp cùng giờ).
- **Tiêu chí** (Quản trị › Tiêu chí): 3 phần *Thi đua nề nếp*, *Sổ theo dõi tiết học* (hệ số quy đổi, bước điểm chấm nhanh, lỗi trừ tiết/phối hợp, lỗi GVBM được ghi), *Nhóm tiêu chí*. Bật/tắt nhanh “cần ảnh”, “GVBM ghi”, “áp dụng”; tiêu chí đã dùng không xóa được mà chuyển “ngưng”.
- **Giao diện** (Tài khoản & giao diện): 6 chủ đề màu, 4 cỡ chữ, ảnh nền (ảnh trường / ảnh tự chọn / không ảnh), ẩn hiện khẩu hiệu – lưu trên từng máy.
- Ảnh cổng trường ở màn hình đăng nhập và trang chủ: `web/public/brand/truong.jpg`.
- **Máy chủ đã cài bản 1.1 cần chạy thêm `supabase/supabase_update_1_2.sql`** (chạy lại nhiều lần không sao).

## 8. Cập nhật 1.3 (15/12/2026)
- **Mẫu Excel riêng từng chức năng**: Tài khoản (tạo tài khoản kèm mật khẩu ban đầu, vai trò – kích hoạt ngay), Lớp, Học sinh (thêm Ngày sinh, Nơi ở hiện tại, Số điện thoại), Thời khóa biểu. Mỗi chức năng có nút *Tải mẫu*, *Kèm dữ liệu*, *Nhập từ Excel*.
- **Thông tin cá nhân học sinh** lưu bảng riêng `student_private`: chỉ Tổng phụ trách, Liên đội trưởng, GVCN lớp xem/sửa; cờ đỏ, ban cán sự không xem được.
- **Điểm đặc thù / Điểm cộng** theo tuần (Duyệt & giải trình › Điểm đặc thù / cộng), bắt buộc lý do, cộng vào Tổng điểm tuần, khóa theo tuần.
- **Xuất Excel theo mẫu của trường** (Bảng xếp hạng): *Tổng hợp thi đua tuần* (các cột lỗi ghi số lượt; Tổng điểm trừ theo Quy chế; Tổng điểm = 100 − trừ + Điểm SĐB×10 + đặc thù + cộng; thêm cột Xếp hạng), *tháng* (CỘNG = tổng tuần, xếp hạng theo trung bình tuần, Nhất/Nhì/Ba), *năm học* (tháng 9 → tháng 5, Tổng = trung bình các tháng có điểm, thêm cột Xếp hạng). File mẫu gốc: `web/public/templates/`.
- Mỗi tiêu chí có ô **“Cột trong mẫu Tổng hợp thi đua tuần”** để tự gán khi thêm lỗi mới.
- Admin **đặt lại mật khẩu** cho người quên (Tài khoản › Phân quyền).
- **Máy chủ đang dùng cần chạy `supabase/supabase_update_1_3.sql`** (sau 1.2).

## 9. Cập nhật 1.4 (15/12/2026) – Thời khóa biểu theo mẫu trường
- *Quản trị › Thời khóa biểu › Nhập TKB*: chọn file **Buổi sáng** (khối 7, 9) và **Buổi chiều** (khối 6, 8) đúng mẫu trường (hàng: Thứ – Tiết; cột: lớp; ô: “Môn - Tên GV”; “x” = không có tiết).
- Môn viết tắt được chuẩn hóa (AV → Tiếng Anh, MT → Mĩ thuật, TNHN/TN-HN → Hoạt động trải nghiệm, hướng nghiệp…); **KHTN tách Sinh / Lí / Hóa**.
- **SHDC, SHL** lưu trên TKB nhưng **không chấm sổ TDTH** (bật/tắt “chấm TDTH” từng môn trong mục Môn học).
- Tên giáo viên trên TKB ghép với tài khoản qua trường **“Tên trong TKB”** (tự ghép theo tên gọi nếu duy nhất; tên chưa ghép thì chọn tài khoản hoặc tạo nhanh tài khoản mới). Ghép một lần, lần sau tự nhận.
- Cảnh báo giáo viên dạy 2 lớp cùng giờ. TKB áp dụng từ 14/12/2026 (nhà trường chọn).
- **Xuất TKB buổi sáng / buổi chiều** ra đúng mẫu để in, sửa và nhập lại.
- Cờ đỏ: danh sách lớp tự lọc theo buổi học; buổi mặc định theo giờ hiện tại.
- **Máy chủ chạy thêm `supabase/supabase_update_1_4.sql`.**

## 10. Cập nhật 1.5 (15/12/2026) – Nhắc lịch dạy GVBM
- Trang chủ của giáo viên có khung **“Lịch dạy hôm nay”** (tiết, lớp, môn, đã chấm/chưa chấm).
- **06:45** nhắc các tiết buổi sáng, **12:45** nhắc các tiết buổi chiều (Thứ Hai – Thứ Bảy):
  - APK Android: thông báo hệ thống hẹn sẵn 7 ngày (báo cả khi không mở app), tự làm mới khi mở app; cần cho phép thông báo.
  - Windows: báo khi app chạy; đóng cửa sổ thì app xuống khay hệ thống; menu khay có “Khởi động cùng Windows”.
  - Máy chủ (pg_cron) ghi vào mục **Thông báo** trong app cho mọi giáo viên – xem được trên mọi thiết bị, kể cả iPhone.
- Bật/tắt nhắc ở *Tài khoản & giao diện › Nhắc lịch dạy*.
- **Máy chủ chạy thêm `supabase/supabase_update_1_4.sql` và `supabase_update_1_5.sql`.**

## 11. Bộ kiểm thử nghiệm thu
| Mã | Kết quả |
|---|---|
| TC01–TC07 | Tự động (`npx vitest run`) – đạt |
| TC01, TC02, TC08, TC09, TC10, TC12 | Kiểm tra trên PostgreSQL thật với RLS và trigger – đạt |
| TC11, TC13 | Kiểm tra bằng trình duyệt tự động: tạo nhận xét tuần, xuất Excel/Word/PDF – đạt |
| TC14 | Năm học cũ giữ nguyên, chọn lại trong *Quản trị › Năm học & tuần* |

## 12. Cập nhật 1.6 – Quên mật khẩu
Chạy `supabase/supabase_update_1_6.sql` trong SQL Editor (cài mới thì `supabase_setup.sql` đã gồm sẵn).
- **Tự lấy lại bằng mã khôi phục**: khi còn đăng nhập được, mỗi người vào *Tài khoản & giao diện › Mã khôi phục mật khẩu › Tạo mã* và ghi lại mã (10 ký tự, chỉ hiện 1 lần). Khi quên: màn hình đăng nhập › *Quên mật khẩu?* › nhập tên đăng nhập + mã + mật khẩu mới. Mã dùng 1 lần; sai 5 lần thì khóa 15 phút.
- **Nhờ Tổng phụ trách**: chưa có mã thì chọn tab này, nhập SĐT; yêu cầu vào mục *Thông báo* của Admin, Admin đặt lại ở *Quản trị › Tài khoản › Phân quyền › Đặt lại mật khẩu*.
- Không dùng email khôi phục vì tài khoản dùng email nội bộ (tên đăng nhập), không có hộp thư thật.

## 13. Máy chủ báo lỗi "Could not find the '…' column … in the schema cache"
Nghĩa là máy chủ chưa chạy các bản cập nhật. Mở Supabase › **SQL Editor** › New query, dán **toàn bộ** `supabase/supabase_update_tat_ca.sql` (gộp 1.2 → 1.6, chạy lại nhiều lần không sao) › **Run**. Thấy dòng "Đã cập nhật đủ 1.2 → 1.6" là xong; mở lại app.

## 14. Cập nhật 1.7
Chạy `supabase/supabase_update_tat_ca.sql` (đã gộp 1.2 → 1.7; chạy lại không sao) hoặc riêng `supabase_update_1_7.sql`.
- **Tài khoản Đã khóa**: không hiện ở các danh sách chọn (GVCN, phân công, thời khóa biểu, ghép tên TKB, nhắc lịch, thông báo). Phiếu, điểm cũ vẫn giữ tên người ghi. Quản trị › Tài khoản có bộ lọc Hoạt động / Chờ duyệt / Đã khóa.
- **GVCN nhập danh sách lớp**: Lớp của tôi › Học sinh › Tải mẫu trống / Nhập danh sách từ Excel. Cột: Mã số định danh (12 số), Họ và tên, Ngày sinh, Giới tính, Địa chỉ. Trùng mã → cập nhật; mã mới → thêm; học sinh không có trong file giữ nguyên. Mã định danh, ngày sinh, địa chỉ lưu ở bảng bảo mật.
- **Thời khóa biểu**: ô ghi "Môn - Tên GV" (vd Toán - An).
  - GVCN: Lớp của tôi › Thời khóa biểu – mẫu 1 lớp (2 trang Sáng, Chiều), chỉ nhập được lớp mình.
  - Tổng phụ trách: Quản trị › Thời khóa biểu – Mẫu toàn trường (trống / điền sẵn), hoặc file Sáng/Chiều của trường như trước.
- Màn hình đăng nhập và Trang chủ có dòng "Chịu trách nhiệm nội dung: Bùi Quốc Tuệ".

## 15. Cập nhật 1.8
Chạy `supabase/supabase_update_tat_ca.sql` (gộp 1.2 → 1.8) trong SQL Editor.
- **Nhập thời khóa biểu có lỗi vẫn nhập được**: app liệt kê cảnh báo (ô không tách được, giáo viên chưa ghép, môn chưa có, GV trùng giờ…) nhưng không chặn; nút "Vẫn nhập N tiết" chỉ nhập các tiết hợp lệ, tiết lỗi để trống. Mỗi tên giáo viên có lựa chọn "Bỏ qua các tiết này".
- **Thông báo Kế hoạch công tác Đội và Góp ý** (máy chủ tự tạo bằng trigger):
  - Kế hoạch mới hoặc sửa tên/thời gian/nội dung → báo mọi tài khoản đang hoạt động (đổi tiến độ không báo).
  - Góp ý mới → báo Tổng phụ trách và Liên đội trưởng; góp ý được trả lời → báo người gửi.
  - Menu hiện nhãn "N mới" ở Kế hoạch công tác Đội và Góp ý; mở mục thì tự đánh dấu đã đọc.
  - Báo ra màn hình điện thoại/máy tính (bật/tắt ở mục Thông báo); app kiểm tra thông báo mới mỗi phút và khi mở lại app.

## 16. Cập nhật 1.9 – Lịch trực Cờ đỏ theo tuần
Không cần chạy SQL mới (dùng bảng phân công sẵn có).
- Quản trị › **Lịch trực Cờ đỏ**: chọn tuần, xem bảng lớp × Thứ 2–7 (ô đỏ nhạt = chưa có người trực).
- **Xuất lịch tuần này (điền sẵn)** / **Tải mẫu trống**: file Excel hàng = lớp được kiểm tra (kèm cột Buổi), cột = Thứ 2 … Thứ 7, ô ghi tên đăng nhập Cờ đỏ (nhiều người cách nhau dấu phẩy); trang DanhSachCoDo liệt kê tài khoản Cờ đỏ.
- **Nhập lịch trực từ Excel**: chọn tuần áp dụng (đọc từ dòng "Áp dụng từ ngày" trong file). Lịch mới thay toàn bộ phân công Cờ đỏ từ thứ Hai tuần đó trở đi; các tuần đã qua giữ nguyên. Ô sai tên/lớp chưa có chỉ cảnh báo, không chặn. Tài khoản chưa có vai trò Cờ đỏ được tự thêm vai trò.
- Muốn kiểm tra một lớp ở buổi khác buổi học: thêm một hàng cho lớp đó với Buổi khác; Cờ đỏ sẽ thấy lớp đó trong danh sách buổi ấy.
