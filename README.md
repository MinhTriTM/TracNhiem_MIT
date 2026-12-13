# TracNhiem_MIT

Ứng dụng trắc nghiệm tự học: frontend Vite/React (`frontend/`, cổng 3000)
+ backend Express (`backend/`, cổng 5051) đọc đề từ `Database/`.

## Chạy local

Backend yêu cầu token xác thực cho mọi API (trừ `GET /health`) và từ chối
mọi request nếu chưa cấu hình token:

```bash
cp backend/.env.example backend/.env   # sửa API_TOKEN thành chuỗi ngẫu nhiên dài
cd backend && npm install && npm run build && npm start
```

Mặc định backend chỉ nghe `127.0.0.1:5051` (`HOST` để đổi) và CORS chỉ cho
phép origin frontend local (`CORS_ORIGINS`, phân tách bằng dấu phẩy).
Client gọi API phải gửi header `Authorization: Bearer <API_TOKEN>`
(hoặc `X-API-Token: <API_TOKEN>`), kể cả `mode=practice` (chế độ trả đáp án).

Kiểm tra hồi quy bảo mật: `cd backend && npm test`.
