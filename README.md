# Jayaduta API
**JAYADUTA API** adalah layanan backend untuk integrasi administrasi kependudukan tingkat desa dengan SIAK Dukcapil Kabupaten Tabanan—mendukung pengajuan permohonan via Operator Desa, formulir dinamis, verifikasi dokumen, survei layanan, arsip digital, serta audit trail.

---

## 🛠️ Tech Stack

* **Runtime & Framework:** Node.js, Express.js
* **Language:** TypeScript
* **Database & ORM:** PostgreSQL, Prisma ORM (v7)
* **Authentication:** JWT (Access Token) + HTTP-Only Cookie (Refresh Token), Device Fingerprint, Email OTP, Password Hashing (bcrypt/Argon2), RBAC
* **Validation:** Zod
* **Testing:** Jest, Supertest
* **API Documentation:** OpenAPI 3.0.3 (Swagger UI / Redoc)

---

## Role

* ** Masyarakat:** Memantau status/riwayat permohonan layanan kependudukan, melihat pengumuman/informasi terbaru, mengajukan usulan perbaikan dokumen, mengisi survei/ulasan layanan, serta mengakses dokumen hasil sesuai ketentuan.
* ** Operator Desa:** Menginput dan mengirimkan permohonan layanan warga (formulir dinamis, foto selfie verifikasi, dan berkas persyaratan), menangani antrean/revisi dari sisi desa, mengisi survei kinerja petugas Dukcapil, serta mengelola status/pencetakan dokumen hasil di tingkat desa.
* ** Operator Dukcapil:** Memverifikasi dan memvalidasi data serta berkas permohonan yang masuk dari desa, menandai catatan revisi per field atau dokumen bila belum sesuai, memproses layanan ke SIAK, mengunggah dokumen hasil layanan, dan mengelola arsip sesuai izin yang diberikan.
* ** Admin Sistem:** Mengelola akun pengguna dan status cuti operator, menetapkan penugasan wilayah desa (operator_villages), mengatur hak akses arsip digital (archive_permissions), mengelola master layanan/persyaratan/form dinamis serta pengumuman, mengubah pengaturan global (system_settings), dan memantau audit logs / aktivitas pengguna

---

## 🚀 Getting Started

### Prerequisites

Ensure you have the following installed on your local machine:
* **Node.js** (v26)
* **npm**
* **PostgreSQL**

### Installation

1. **Clone the repository:**
   ```bash
   git clone https://github.com/PT-Dimata-Sora-Jayate/jayaduta-api.git
   cd jayaduta-api
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Environment Setup:**
   Copy the example environment file and configure your variables:
   ```bash
   cp .env.example .env
   ```
   Open .env and fill in your database connection string and JWT secrets:
   ```
   PORT=5000
   NODE_ENV="development"

  DATABASE_URL="postgresql://user:password@localhost:5432/jayaduta?schema=public"
  DATA_ENCRYPTION_KEY="your_data_encryption_key"
  
  JWT_ACCESS_SECRET="your_jwt_access_secret_key"
  JWT_ACCESS_EXPIRES_IN="15m"
  JWT_REFRESH_SECRET="your_jwt_refresh_secret_key"
  JWT_REFRESH_EXPIRES_IN="7d"
  
  CORS_ORIGIN="http://localhost:3000,http://127.0.0.1:3000,http://localhost:3100,http://127.0.0.1:3100"

  # Konfigurasi SMTP Email
  SMTP_HOST=smtp.gmail.com
  SMTP_PORT=587
  SMTP_SECURE=false
  SMTP_USER=email_pengirim@gmail.com
  SMTP_PASS=app_password_atau_password_smtp
  MAIL_FROM="Jayaduta" <email_pengirim@gmail.com>
   ```

4. **Database Setup & Migrations:**
   Run Prisma migrations to set up your database schema:
   ```bash
   npx prisma migrate dev
   ```

5. **Start the Development Server:**
   ```bash
   npm run dev
   ```
   The API server will run at `http://localhost:5000`

### 🧪 Running Tests
FinPulse utilizes Jest for unit and integration testing.
```bash
# Run all unit and integration tests
npm run test

# Run tests in watch mode
npm run test:watch

# Run test coverage report
npm run test:coverage
```

### 📁 Project Structure
```plaintext
.
├── prisma/               # Database schema and migration files
├── src/                  # Source code (Controllers, Services, Routes, Middlewares, etc)
├── test/                 # Jest test suites (Integration & Unit tests)
├── .env.example          # Environment variables template
├── tsconfig.json         # TypeScript configuration
└── babel.config.json     # Jest configuration
```
