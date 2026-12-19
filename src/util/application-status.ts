import { ApplicationStatus } from "@prisma/client";

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
    BELUM_DIPROSES: "Belum Diproses",
    BELUM_DIPROSES_USULAN_PERBAIKAN: "Belum Diproses (Usulan Perbaikan)",
    MENUNGGU_PERBAIKAN: "Menunggu Perbaikan",
    MENUNGGU_REVISI: "Menunggu Revisi",
    TERVALIDASI: "Tervalidasi",
    DIPROSES_SIAK: "Diproses SIAK",
    SELESAI: "Selesai",
    DIPROSES_DUKCAPIL: "Diproses Dukcapil",
    DIPROSES_DUKCAPIL_USULAN_PERBAIKAN: "Diproses Dukcapil (Usulan Perbaikan)",
    PERLU_REVISI: "Perlu Revisi",
    DOKUMEN_SELESAI: "Dokumen Selesai",
    DIPROSES_DESA: "Diproses Desa",
};