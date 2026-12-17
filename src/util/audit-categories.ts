export const AUDIT_CATEGORIES = {
    AUTH: 'Autentikasi & Sesi',
    APPLICATION: 'Pengajuan Permohonan',
    VERIFICATION: 'Verifikasi & Validasi',
    SIAK: 'Pemrosesan Dokumen SIAK',
    REVISION_PROPOSAL: 'Usulan Perbaikan',
    DOCUMENT_PRINT: 'Unduh & Cetak Dokumen',
    USER_MANAGEMENT: 'Manajemen Pengguna',
    SERVICE_MANAGEMENT: 'Manajemen Layanan',
    ARCHIVE_ACCESS: 'Akses Arsip Digital',
    SYSTEM_CONFIG: 'Pengaturan Sistem & Konten'
} as const;

export type AuditCategory = typeof AUDIT_CATEGORIES[keyof typeof AUDIT_CATEGORIES];

// Dipakai untuk endpoint GET /api/audit-logs/categories
export const AUDIT_CATEGORY_OPTIONS = Object.values(AUDIT_CATEGORIES);