<div align="center">
  <img src="assets/logo.svg" alt="TruyenSplit Logo" width="64" height="64" />
  <h1>TruyenSplit</h1>
  <p><strong>Tách chương EPUB, MOBI, TXT ra file <code>.txt</code> theo tên truyện — tối ưu cho Google NotebookLM</strong></p>
  <p>
    <img src="https://img.shields.io/badge/100%25-Client--Side-4F46E5?style=flat-square" alt="100% Client-Side" />
    <img src="https://img.shields.io/badge/Formats-EPUB%20%7C%20MOBI%20%7C%20PRC%20%7C%20TXT%20%7C%20HTML-2563EB?style=flat-square" alt="Supported Formats" />
    <img src="https://img.shields.io/badge/UI-Tailwind%20CSS%20%2B%20Dark%20Mode-0F172A?style=flat-square" alt="Tailwind CSS + Dark Mode" />
  </p>
</div>

<p align="center">
  <img src="assets/og-image.png" alt="TruyenSplit Preview" width="100%" />
</p>

## Tính năng nổi bật

- **Hỗ trợ đa định dạng & xử lý nhiều truyện cùng lúc**: Đọc trực tiếp một hoặc nhiều file `.epub`, `.mobi`, `.prc`, `.azw` (không DRM, nén PalmDOC), `.txt` và `.html` trong cùng một lượt; hỗ trợ thêm/bỏ truyện, chuyển tab chỉnh sửa từng truyện và xuất hàng loạt thành 1 file `.ZIP` chứa nhiều thư mục riêng biệt theo từng tên truyện.
- **100% riêng tư & cục bộ**: Mọi bước đọc file, tách chương và nén ZIP đều chạy ngay trên trình duyệt của bạn, không gửi dữ liệu lên máy chủ.
- **Đóng gói theo tên truyện**:
  - Tự động nhận diện tên truyện & tác giả từ metadata (cho phép chỉnh sửa trước khi tải).
  - Tải về file `<Tên Truyện>.zip` chứa sẵn thư mục `<Tên Truyện>/001 - Chương 1....txt`.
  - Hỗ trợ **Lưu trực tiếp vào thư mục** trên máy (Chrome/Edge) không cần giải nén.
- **Tối ưu cho Google NotebookLM**:
  - Chọn xuất **Mỗi chương 1 file** hoặc **Gộp cho NotebookLM** (tự động chia ≤ 45 file để nằm gọn trong giới hạn 50 nguồn/sổ tay của bản miễn phí).
  - Lọc nhanh trang ngắn (`< 100 từ` như bìa, mục lục, lời tựa) và xem trước / sao chép nội dung từng chương.
- **Giao diện hiện đại & Dark Mode**: Thiết kế bằng Tailwind CSS, hỗ trợ chuyển đổi Sáng / Tối mượt mà và tự động ghi nhớ lựa chọn.

## Cấu trúc dự án

```text
.
├── index.html                        # Giao diện chính + SEO/Open Graph meta tags
├── style.css                         # Custom scrollbar & drag-and-drop highlight
├── parsers.js                        # Bộ đọc EPUB, MOBI/PRC, TXT, HTML thuần JS
├── app.js                            # Logic UI, Dark Mode, gộp chương & xuất ZIP
├── site.webmanifest                  # Web App Manifest
├── .nojekyll                         # Tắt Jekyll khi host trên GitHub Pages
├── assets/
│   ├── logo.svg                      # Logo vector của TruyenSplit
│   ├── favicon.svg                   # Favicon vector
│   └── og-image.png                  # Ảnh preview Open Graph / Social Share
└── .github/
    └── workflows/
        └── deploy-pages.yml          # GitHub Actions tự động deploy lên GitHub Pages từ nhánh main
```

## Chạy thử trên máy

Không cần cài đặt `node_modules` hay build step. Bạn có thể mở trực tiếp `index.html` hoặc chạy local server:

```bash
python3 -m http.server 8000
```

Sau đó mở trình duyệt tại `http://localhost:8000`.

## Deploy lên GitHub Pages (nhánh `main`)

Dự án đã cấu hình sẵn `.nojekyll` và workflow `.github/workflows/deploy-pages.yml`.

1. Khởi tạo git và đẩy code lên nhánh `main`:
   ```bash
   git init -b main
   git add .
   git commit -m "feat: initial release of TruyenSplit"
   git remote add origin https://github.com/<username>/<repo>.git
   git push -u origin main
   ```
2. Vào **Repository → Settings → Pages**:
   - Mục **Build and deployment → Source**, chọn **GitHub Actions** (hoặc **Deploy from a branch** → nhánh `main`, thư mục `/ (root)`).
3. Mỗi lần push lên `main`, GitHub Actions sẽ tự động publish trang web tại `https://<username>.github.io/<repo>/`.
