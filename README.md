# ITMOment Booth

Ứng dụng web chụp ảnh photobooth chuẩn 35mm ngay trên trình duyệt, ghi **HD Moving PhotoStrip (LIVE)** đồng bộ giữa các khung ảnh, tùy chỉnh bộ lọc/khung/sticker/nền ghép và xuất bản album QR trực tiếp sang **ITMOment Gallery**. Đây là một nửa của hệ sinh thái **ITMOment**, vận hành trên **Vercel + Supabase + Cloudflare R2**.

## Hệ sinh thái ITMOment

| Ứng dụng | Kho mã nguồn | Production URL | Vai trò |
| :--- | :--- | :--- | :--- |
| **ITMOment Booth** | `Photobooth` *(repo này)* | `https://photobooth-itmo.vercel.app` | Web kiosk chụp ảnh 35mm, quay Moving PhotoStrip HD và tạo mã QR |
| **ITMOment Gallery** | `LiveGallery` | `https://livegallery-itmo.vercel.app` | Web khách quét QR `/i/<share_code>`, trang trí ảnh, tự tạo photobooth `/create` và chứa Supabase Edge Functions (`album-publish`, `album-manifest`) |

---

## Tính năng chính

- **Quy trình chụp 3 bước gọn nhẹ (`Bố cục → Chụp ảnh → Hoàn thiện`):**
  - 4 bố cục in: **Dải 3 ảnh (`strip3`)**, **Dải 4 ảnh (`strip4`)**, **Lưới 2×2 (`grid4`)**, **Polaroid (`polaroid`)** — hỗ trợ cả khung dọc và khung ngang.
  - Bộ đếm ngược tùy chỉnh `0–30 giây`, tạm dừng/tiếp tục giữa chuỗi chụp, chụp lại riêng từng tấm, lật gương, điều khiển zoom trong web hoặc zoom trực tiếp trên máy ảnh, và flash tự động (ưu tiên đèn phần cứng, dự phòng flash màn hình).
- **HD Moving PhotoStrip (15fps MP4):** Tự động ghi lại ~1,6 giây chuyển động trước mỗi cú bấm máy cho từng ô ảnh và dựng nền sẵn (session-cached pre-render) thành video MP4 đồng bộ chuyển động kiểu Life4Cuts — không cần chờ mã hóa lại khi bấm tạo mã QR.
- **Tùy chỉnh đa dạng & tài nguyên cục bộ:**
  - Bộ lọc màu 35mm (`Gốc`, `Đen trắng`, `Ấm`, `Lạnh`, `Vintage`, `Nhẹ`), khung ảnh từ Supabase phân loại theo chủ đề (**20/10**, **Lễ hội văn hóa**) kèm tự nhận diện ô ảnh trong suốt.
  - Hỗ trợ thêm **khung PNG/WebP cá nhân** (`≤ 5 MB`) và **ảnh nền cá nhân** (`≤ 8 MB`) lưu cục bộ trong IndexedDB, kéo/xoay/phóng to sticker và ghép nền đa tỷ lệ.
- **Tạo mã QR nhanh & bền bỉ trên mạng sự kiện:**
  - Tải ảnh gốc (`photobooth.jpg`, `moving-strip.mp4`, `photo-01.jpg`…) song song lên Cloudflare R2 rồi sinh mã QR trỏ thẳng về **ITMOment Gallery** (tự kèm `?lang=` theo ngôn ngữ đang chọn).
  - Hỗ trợ xuất ảnh trực tiếp về máy tính hoặc lưu thẳng vào ứng dụng **Ảnh (Photos)** trên iOS/Android.
- **3 ngôn ngữ & 3 giao diện:**
  - Ngôn ngữ: **Tiếng Việt (`vi`)**, **English (`en`)**, **Русский (`ru`)**.
  - Giao diện: **❄️ Tuyết rơi mùa đông** *(mặc định — hiệu ứng tuyết rơi tự tạm dừng khi đang chụp để dồn toàn lực cho camera, mái tuyết/nhũ băng trên panel, cây thông & người tuyết ở 2 góc)*, **🌙 Phòng tối 35mm**, **☀️ Giấy sáng**.

---

## Kiến trúc hệ thống & Luồng xuất bản QR

```mermaid
flowchart LR
    Cam["Webcam / USB Capture Card<br/>(DSLR / Mirrorless)"]
    Booth["ITMOment Booth<br/>(Capture · Canvas · Pre-render MP4)"]
    Publish["Supabase Edge Function<br/>album-publish"]
    R2[("Cloudflare R2<br/>Private Bucket")]
    Gallery["ITMOment Gallery<br/>(Khách quét QR /i/code)"]

    Cam --> Booth
    Booth -- "1. POST init (JSON)" --> Publish
    Booth -- "2. 5× Parallel Presigned PUT<br/>(3 retries · 30s timeout)" --> R2
    Booth -- "3. POST complete (verify HEAD + publish)" --> Publish
    Publish -- "Trả shareCode + URL" --> Booth
    Booth -. "Hiển thị mã QR" .-> Gallery
```

### Luồng tải lên đáng tin cậy trong `src/galleryPublish/`
1. **Chuẩn bị tệp (`encoding.ts`):** Giữ nguyên chất lượng ảnh gốc (JPEG `0.97`, strip JPEG `0.97`, video Moving PhotoStrip MP4) với tên tệp chuẩn tiếng Anh (`photobooth.jpg`, `moving-strip.mp4`, `photo-01.jpg`…).
2. **`POST action: "init"` (`publish.ts`):** Có **timeout 20s + tự retry 1 lần** khi gặp lỗi mạng/`5xx`. Nhận về `mode: "r2-direct"`, `albumId`, `uploadToken` và danh sách Presigned `PUT` URL đã kiểm tra scheme an toàn (`https:` hoặc `localhost`).
3. **Upload song song lên R2 (`transport.ts`):** Tối đa **5 luồng song song**, mỗi tệp có **timeout 30s** và tối đa **3 lần thử với exponential backoff** (`350ms → 700ms`). Nếu vẫn lỗi, chờ các lượt đang chạy kết thúc rồi gửi `action: "abort"` (timeout 6s) để dọn bản nháp và tệp R2.
4. **`POST action: "complete"`:** Có **timeout 20s + tự retry 1 lần** khi rớt mạng thoáng qua trước khi hủy, tránh mất công upload lại cả 6 tệp.
5. **Tương thích ngược:** Tự động fallback sang `multipart/form-data` (timeout 45s) nếu máy chủ chưa cấu hình R2 (`mode: "multipart"` hoặc trả `400`/`415` cho JSON `init`).
6. **Tối ưu bộ nhớ cho kiosk chạy liên tục 100+ phiên/giờ:** Tái sử dụng cache phân tích ô khung trong suốt `analyzeFrame` (LRU 64 mục) giữa `strip.ts` và `movingStrip.ts`, đồng thời giải phóng toàn bộ canvas tạm (`width = 0; height = 0`) sau khi chụp, dựng video và xuất ảnh.

---

## Cấu trúc thư mục

```text
Photobooth/
├── index.html                    # Entry HTML + inline script chống nháy theme (đã khóa hash CSP)
├── vercel.json                   # SPA rewrite, cache /assets 1 năm, CSP & Permissions-Policy camera=(self)
├── src/
│   ├── App.tsx                   # Điều phối luồng Setup -> Capture -> Edit, pre-render Moving Strip & tạo QR
│   ├── components/               # Topbar, SetupScreen, CaptureScreen, SelectionScreen, EditorScreen, BoothModals, SnowfallOverlay...
│   ├── galleryPublish/           # publish.ts, transport.ts (timeout/retry), encoding.ts, concurrency.ts, types.ts
│   ├── hooks/                    # useCamera (DSLR/webcam + burst), useBoothCatalog, useTheme, useNotices
│   ├── i18n/                     # Đa ngôn ngữ VI / EN / RU + đồng bộ ?lang= sang ITMOment Gallery
│   ├── lib/                      # supabase.ts, frames/stickers/backgrounds, localFrames/localBackgrounds (IndexedDB), saveMedia
│   ├── rendering/                # strip.ts, movingStrip.ts, collage.ts, export.ts (tự giải phóng VRAM canvas)
│   └── styles/                   # tokens, shell, setup, capture, selection, editor, modals, winter, responsive
├── supabase/migrations/          # Bản đồng bộ migrations schema frames/stickers/backgrounds & bảo mật R2
└── tests/                        # 13 file test Vitest (63 unit test: publish/retry/timeout, movingStrip, geometry, saveMedia, CSP...)
```

---

## Chạy local

Yêu cầu: **Node.js 20+** và **pnpm 11+**.

1. Cài đặt phụ thuộc và tạo tệp môi trường:

```bash
pnpm install
cp .env.example .env.local
```

2. Điền biến công khai vào `.env.local` *(tuyệt đối không đưa `service_role` hoặc thông tin R2 vào biến `VITE_*`)*:

```env
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
VITE_GALLERY_PUBLISH_URL=https://<project-ref>.supabase.co/functions/v1/album-publish
```

> Nếu chưa cấu hình Supabase, ứng dụng vẫn chạy đầy đủ bằng bộ khung mẫu tích hợp sẵn để phát triển cục bộ.

3. Khởi chạy máy chủ phát triển:

```bash
pnpm dev
```

---

## Dùng với máy ảnh ngoài (DSLR / Mirrorless)

- Hỗ trợ chọn trực tiếp nguồn camera (`capture.cameraDeviceLabel`) từ webcam tích hợp, webcam USB hoặc máy ảnh chuyên nghiệp (Sony, Fujifilm X-T4, Canon…) qua **HDMI → USB Capture Card** (khuyến nghị `1080p 30/60fps Clean HDMI`, tắt hiển thị thông số OSD trên máy ảnh) hoặc phần mềm webcam chính hãng.
- Khi kết nối qua USB Capture Card (UVC), luồng video vào trình duyệt vẫn hoạt động bình thường như camera chuẩn nên **Moving PhotoStrip (LIVE)** vẫn ghi mượt 15fps.
- Có tùy chọn **Điều khiển zoom trên máy ảnh** (tắt digital zoom trong web để dùng ống kính thật cho độ nét tối đa).

---

## Scripts & Kiểm thử

```bash
pnpm dev          # Chạy máy chủ phát triển Vite
pnpm typecheck    # Kiểm tra kiểu TypeScript (app + node configs)
pnpm test         # Chạy 63 unit test Vitest (geometry, rendering, R2 publish/retry/timeout, CSP hash...)
pnpm build        # Kiểm tra kiểu + build bản production vào dist/
pnpm preview      # Xem trước bản production cục bộ
```

**Kết quả kiểm thử chịu tải thực tế (tạo mã QR liên tục):**
- **100 / 100 mã QR thành công (100%)** trong `90.27 giây` (gấp 40× tốc độ thực tế 100 QR/giờ), bao gồm 2 đợt 5 kiosk bắn đồng thời (`0` lỗi, `0` suy giảm độ trễ từ QR #1 đến QR #100).
- Album đầy đủ ~2.65 MB (`strip + 4 ảnh + video MP4 1.8 MB`): hoàn tất trong **`1.15s – 3.61s`**.

---

## Triển khai lên Vercel

Tệp `vercel.json` đã cấu hình sẵn:
- **SPA Rewrite:** Chuyển mọi đường dẫn về `/index.html` (giữ nguyên `/assets/*`, `/_vercel/*`, `/favicon.svg`, `/robots.txt`).
- **Cache bất biến:** `Cache-Control: public, max-age=31536000, immutable` cho `/assets/*`.
- **Bảo mật & Quyền thiết bị:** `HSTS` (2 năm + preload), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self), microphone=(), geolocation=()` (chỉ xin quyền camera trên chính tên miền, chặn micro & vị trí).
- **Content-Security-Policy:** Cho phép `*.supabase.co`, `*.r2.cloudflarestorage.com`, Google Fonts, Vercel Analytics, `blob:`, `data:` và đúng mã băm **SHA-256** của đoạn inline `<script>` chống nháy theme trong `index.html` (`tests/galleryPublish.test.ts` tự kiểm tra khớp hash).

Cài đặt trong **Vercel Project Settings**:
- Framework Preset: **Vite** · Build Command: `pnpm run build` · Output Directory: `dist`.
- Environment Variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_GALLERY_PUBLISH_URL`.
- Đảm bảo tên miền production của `ITMOment Booth` đã được khai báo trong secret `ALLOWED_PHOTOBOOTH_ORIGINS` trên Supabase và mục `AllowedOrigins` trong CORS Policy của bucket Cloudflare R2 (xem chi tiết tại README của `LiveGallery`).
