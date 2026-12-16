import "dotenv/config";
import bcrypt from "bcrypt";
import { PrismaClient, UserRole, FormFieldType, ApplicationStatus, NotificationTargetRole } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { hashNik, encryptText } from "../src/util/crypto-helper";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

async function main() {
    const passwordHash = await bcrypt.hash("password123", 10);

    // 1. Wilayah (Kecamatan & Desa)
    const district = await prisma.district.upsert({
        where: { code: "510205" },
        update: {},
        create: { code: "510205", name: "Kecamatan Tabanan" },
    });

    const village1 = await prisma.village.upsert({
        where: { code: "5102051001" },
        update: {},
        create: { districtId: district.id, code: "5102051001", name: "Delod Peken" },
    });

    const village2 = await prisma.village.upsert({
        where: { code: "5102051002" },
        update: {},
        create: { districtId: district.id, code: "5102051002", name: "Dauh Peken" },
    });

    // 2. Akun Testing (Masyarakat, Operator Desa, Operator Dukcapil)
    const citizen = await prisma.user.upsert({
        where: { email: "warga@jayaduta.test" },
        update: {},
        create: {
            role: UserRole.MASYARAKAT,
            nikEncrypted: encryptText("5102050101900001"),
            nikHash: hashNik("5102050101900001"),
            username: "wargates",
            email: "warga@jayaduta.test",
            phoneNumber: "081234567801",
            fullName: "I Made Warga",
            passwordHash,
            villageId: village1.id,
            isActive: true,
        },
    });

    const opdes = await prisma.user.upsert({
        where: { email: "opdes@jayaduta.test" },
        update: {},
        create: {
            role: UserRole.OPERATOR_DESA,
            nikEncrypted: encryptText("5102050303920003"),
            nikHash: hashNik("5102050303920003"),
            username: "opdestes",
            email: "opdes@jayaduta.test",
            phoneNumber: "081234567802",
            fullName: "Ni Luh Operator Desa",
            passwordHash,
            villageId: village1.id,
            isActive: true,
        },
    });

    const opduk = await prisma.user.upsert({
        where: { email: "opduk@jayaduta.test" },
        update: {},
        create: {
            role: UserRole.OPERATOR_DUKCAPIL,
            nikEncrypted: encryptText("5102050202880002"),
            nikHash: hashNik("5102050202880002"),
            username: "opduktes",
            email: "opduk@jayaduta.test",
            phoneNumber: "081234567803",
            fullName: "I Wayan Operator Dukcapil",
            workUnit: "Bidang Pelayanan Pendaftaran Penduduk",
            passwordHash,
            isActive: true,
        },
    });

    // Tugaskan desa ke Operator Dukcapil
    for (const v of [village1, village2]) {
        await prisma.operatorVillage.upsert({
            where: { userId_villageId: { userId: opduk.id, villageId: v.id } },
            update: {},
            create: { userId: opduk.id, villageId: v.id },
        });
    }

    // 3. Layanan + Syarat + Form Field
    const serviceKK = await prisma.service.upsert({
        where: { code: "KK-BARU" },
        update: {},
        create: {
            code: "KK-BARU",
            name: "Penerbitan Kartu Keluarga Baru",
            category: "Pendaftaran Penduduk",
            description: "Layanan pembuatan Kartu Keluarga baru bagi penduduk Kabupaten Tabanan.",
            estimatedSla: "2 Hari Kerja",
            handlingUnit: "Bidang Pelayanan Pendaftaran Penduduk",
            isActive: true,
            requirements: {
                create: [
                    { code: "REQ-KK-1", groupTitle: "Dokumen Utama", name: "Formulir F-1.01", isMandatory: true, sortOrder: 1 },
                    { code: "REQ-KK-2", groupTitle: "Dokumen Pendukung", name: "Fotokopi KTP-el", isMandatory: true, sortOrder: 2 },
                ],
            },
            formFields: {
                create: [
                    { sectionName: "Data Pemohon", fieldKey: "nama_kepala_keluarga", fieldLabel: "Nama Kepala Keluarga", fieldType: FormFieldType.TEXT, isRequired: true, sortOrder: 1 },
                    { sectionName: "Data Pemohon", fieldKey: "nik_kepala_keluarga", fieldLabel: "NIK Kepala Keluarga", fieldType: FormFieldType.NIK, isRequired: true, sortOrder: 2 },
                ],
            },
        },
    });

    // 4. Pengumuman
    const existingAnn = await prisma.announcement.findFirst({ where: { title: "Jadwal Pelayanan Disdukcapil Tabanan" } });
    if (!existingAnn) {
        await prisma.announcement.create({
            data: {
                title: "Jadwal Pelayanan Disdukcapil Tabanan",
                content: "Pelayanan tatap muka buka Senin–Kamis pukul 07.30–15.30 WITA dan Jumat pukul 07.30–13.00 WITA.",
                isPublished: true,
                publishedAt: new Date(),
                createdBy: opduk.id,
            },
        });
    }

    // 5. Preferensi Notifikasi
    await prisma.notificationPreference.upsert({
        where: { code: "STATUS_PERMOHONAN" },
        update: {},
        create: {
            code: "STATUS_PERMOHONAN",
            title: "Perubahan Status Permohonan",
            description: "Notifikasi saat status permohonan berubah",
            targetRole: NotificationTargetRole.ALL,
            sortOrder: 1,
        },
    });

    // 6. Contoh Permohonan (1 Antrean Baru & 1 Selesai untuk tes Ulasan)
    await prisma.application.upsert({
        where: { ticketNumber: "TKT-20261216-0001" },
        update: {},
        create: {
            ticketNumber: "TKT-20261216-0001",
            serviceId: serviceKK.id,
            villageId: village1.id,
            citizenUserId: citizen.id,
            submittedByOpdesId: opdes.id,
            assignedOpdukId: opduk.id,
            applicantNikEncrypted: encryptText("5102050101900001"),
            applicantNikHash: hashNik("5102050101900001"),
            applicantName: "I Made Warga",
            applicantPhone: "081234567801",
            applicantEmail: "warga@jayaduta.test",
            formData: { nama_kepala_keluarga: "I Made Warga", nik_kepala_keluarga: "5102050101900001" },
            selfieFilePath: "uploads/dummy-selfie.jpg",
            status: ApplicationStatus.BELUM_DIPROSES,
        },
    });

    await prisma.application.upsert({
        where: { ticketNumber: "TKT-20261216-0002" },
        update: {},
        create: {
            ticketNumber: "TKT-20261216-0002",
            serviceId: serviceKK.id,
            villageId: village1.id,
            citizenUserId: citizen.id,
            submittedByOpdesId: opdes.id,
            assignedOpdukId: opduk.id,
            applicantNikEncrypted: encryptText("5102050101900001"),
            applicantNikHash: hashNik("5102050101900001"),
            applicantName: "I Made Warga",
            applicantPhone: "081234567801",
            applicantEmail: "warga@jayaduta.test",
            formData: { nama_kepala_keluarga: "I Made Warga", nik_kepala_keluarga: "5102050101900001" },
            selfieFilePath: "uploads/dummy-selfie.jpg",
            status: ApplicationStatus.SELESAI,
            completedAt: new Date(),
        },
    });


    const dummyRefreshHash = hashNik("dummy-refresh-warga-postman-test-1");
    await prisma.userSession.upsert({
        where: { refreshTokenHash: dummyRefreshHash },
        update: {
            deviceFingerprint: "postman-test-1",
            isDeviceTrusted: true,
            revokedAt: null,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
        create: {
            userId: citizen.id,
            deviceFingerprint: "postman-test-1",
            deviceInfo: "Postman Test",
            ipAddress: "127.0.0.1",
            refreshTokenHash: dummyRefreshHash,
            isDeviceTrusted: true,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
    });

    console.log("Seed data JAYADUTA berhasil dijalankan!");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(async () => {
        await prisma.$disconnect();
    });