-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('MASYARAKAT', 'OPERATOR DESA', 'OPERATOR DUKCAPIL', 'ADMIN SISTEM');

-- CreateEnum
CREATE TYPE "notification_target_role" AS ENUM ('ALL', 'MASYARAKAT', 'OPERATOR DESA', 'OPERATOR DUKCAPIL', 'ADMIN SISTEM');

-- CreateEnum
CREATE TYPE "otp_purpose" AS ENUM ('LOGIN NEW DEVICE', 'SESSION EXPIRED', 'RESET PASSWORD');

-- CreateEnum
CREATE TYPE "otp_channel" AS ENUM ('EMAIL');

-- CreateEnum
CREATE TYPE "form_field_type" AS ENUM ('TEXT', 'NUMBER', 'NIK', 'DATE', 'SELECT', 'TEXTAREA', 'DECIMAL');

-- CreateEnum
CREATE TYPE "application_status" AS ENUM ('BELUM DIPROSES', 'BELUM DIPROSES (USULAN PERBAIKAN)', 'MENUNGGU PERBAIKAN', 'MENUNGGU REVISI', 'TERVALIDASI', 'DIPROSES SIAK', 'SELESAI', 'DIPROSES DUKCAPIL', 'DIPROSES DUKCAPIL (USULAN PERBAIKAN)', 'PERLU REVISI', 'DOKUMEN SELESAI', 'DIPROSES DESA');

-- CreateEnum
CREATE TYPE "revision_source" AS ENUM ('VERIFIKASI DUKCAPIL', 'USULAN PERBAIKAN WARGA');

-- CreateEnum
CREATE TYPE "print_status" AS ENUM ('BELUM CETAK', 'SIAP CETAK', 'SUDAH CETAK');

-- CreateEnum
CREATE TYPE "document_category" AS ENUM ('PERSYARATAN', 'HASIL LAYANAN');

-- CreateEnum
CREATE TYPE "document_verification_status" AS ENUM ('MENUNGGU', 'SESUAI', 'PERLU DIPERBAIKI');

-- CreateEnum
CREATE TYPE "field_revision_status" AS ENUM ('SESUAI', 'PERLU DIPERBAIKI');

-- CreateEnum
CREATE TYPE "document_action_type" AS ENUM ('PREVIEW', 'DOWNLOAD', 'PRINT');

-- CreateEnum
CREATE TYPE "survey_respondent_role" AS ENUM ('OPERATOR DESA', 'MASYARAKAT');

-- CreateEnum
CREATE TYPE "audit_risk_level" AS ENUM ('NORMAL', 'SENSITIF', 'ANOMALI');

-- CreateTable
CREATE TABLE "districts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "districts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "villages" (
    "id" UUID NOT NULL,
    "district_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "villages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "role" "user_role" NOT NULL,
    "nik_encrypted" TEXT,
    "nik_hash" CHAR(64),
    "kk_number_encrypted" TEXT,
    "avatar_url" VARCHAR(255),
    "username" VARCHAR(50),
    "email" VARCHAR(150) NOT NULL,
    "phone_number" VARCHAR(20) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "access_pin_hash" VARCHAR(255),
    "work_unit" VARCHAR(150),
    "village_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_on_leave" BOOLEAN NOT NULL DEFAULT false,
    "leave_start_date" DATE,
    "leave_end_date" DATE,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "operator_villages" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "village_id" UUID NOT NULL,
    "assigned_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "operator_villages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_sessions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_fingerprint" VARCHAR(255) NOT NULL,
    "device_info" VARCHAR(255),
    "ip_address" VARCHAR(45),
    "refresh_token_hash" CHAR(64) NOT NULL,
    "is_device_trusted" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "otp_verifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "purpose" "otp_purpose" NOT NULL,
    "channel" "otp_channel" NOT NULL DEFAULT 'EMAIL',
    "otp_hash" CHAR(64) NOT NULL,
    "attempt_count" SMALLINT NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ NOT NULL,
    "verified_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "services" (
    "id" UUID NOT NULL,
    "parent_id" UUID,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "category" VARCHAR(100),
    "description" TEXT,
    "procedure_notes" TEXT,
    "estimated_sla" VARCHAR(50),
    "handling_unit" VARCHAR(150),
    "fee_info" VARCHAR(100) NOT NULL DEFAULT 'Gratis / Tidak dipungut biaya',
    "survey_form_url" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_requirements" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "group_title" VARCHAR(150),
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "is_mandatory" BOOLEAN NOT NULL DEFAULT true,
    "allow_multiple_files" BOOLEAN NOT NULL DEFAULT true,
    "max_file_size_kb" INTEGER NOT NULL DEFAULT 2048,
    "allowed_extensions" VARCHAR(100) NOT NULL DEFAULT 'pdf,jpg,jpeg,png',
    "template_file_url" VARCHAR(500),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_requirements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_form_fields" (
    "id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "section_name" VARCHAR(100) NOT NULL,
    "subtitle" VARCHAR(255),
    "field_key" VARCHAR(80) NOT NULL,
    "field_label" VARCHAR(150) NOT NULL,
    "field_type" "form_field_type" NOT NULL,
    "placeholder" VARCHAR(150),
    "options_json" JSONB,
    "validation_rules" JSONB,
    "is_required" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_form_fields_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "applications" (
    "id" UUID NOT NULL,
    "ticket_number" VARCHAR(40) NOT NULL,
    "service_id" UUID NOT NULL,
    "village_id" UUID NOT NULL,
    "citizen_user_id" UUID,
    "submitted_by_opdes_id" UUID NOT NULL,
    "assigned_opduk_id" UUID,
    "applicant_nik_encrypted" TEXT NOT NULL,
    "applicant_nik_hash" CHAR(64) NOT NULL,
    "applicant_name" VARCHAR(150) NOT NULL,
    "applicant_kk_encrypted" TEXT,
    "applicant_phone" VARCHAR(20),
    "applicant_email" VARCHAR(150),
    "applicant_address" TEXT,
    "form_data" JSONB NOT NULL,
    "selfie_file_path" VARCHAR(500) NOT NULL,
    "status" "application_status" NOT NULL,
    "revision_source" "revision_source",
    "general_revision_note" TEXT,
    "archive_register_number" VARCHAR(60),
    "print_status" "print_status" NOT NULL DEFAULT 'BELUM CETAK',
    "print_count" INTEGER NOT NULL DEFAULT 0,
    "has_opdes_survey" BOOLEAN NOT NULL DEFAULT false,
    "has_citizen_survey" BOOLEAN NOT NULL DEFAULT false,
    "estimated_completion_at" TIMESTAMPTZ,
    "completed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_documents" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "requirement_id" UUID,
    "document_category" "document_category" NOT NULL,
    "document_title" VARCHAR(200) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "file_path" VARCHAR(500) NOT NULL,
    "mime_type" VARCHAR(50) NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "verification_status" "document_verification_status" NOT NULL DEFAULT 'MENUNGGU',
    "revision_note" TEXT,
    "is_latest" BOOLEAN NOT NULL DEFAULT true,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_field_revisions" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "field_key" VARCHAR(80) NOT NULL,
    "field_label" VARCHAR(150) NOT NULL,
    "status" "field_revision_status" NOT NULL,
    "revision_note" TEXT,
    "is_resolved" BOOLEAN NOT NULL DEFAULT false,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_field_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_status_logs" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "from_status" VARCHAR(40),
    "to_status" VARCHAR(40) NOT NULL,
    "actor_user_id" UUID NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_status_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_print_logs" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "action_type" "document_action_type" NOT NULL,
    "ip_address" VARCHAR(45),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_print_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "application_surveys" (
    "id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "respondent_user_id" UUID NOT NULL,
    "respondent_role" "survey_respondent_role" NOT NULL,
    "evaluated_opduk_id" UUID,
    "score_ease_of_process" SMALLINT,
    "score_info_clarity" SMALLINT,
    "score_processing_speed" SMALLINT,
    "score_document_accuracy" SMALLINT,
    "score_officer_service" SMALLINT,
    "overall_rating" DECIMAL(2,1) NOT NULL,
    "external_form_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "feedback_note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_surveys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "announcements" (
    "id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "content" TEXT NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT true,
    "published_at" TIMESTAMPTZ,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "announcements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "action_category" VARCHAR(60) NOT NULL,
    "module_name" VARCHAR(80) NOT NULL,
    "reference_number" VARCHAR(60),
    "risk_level" "audit_risk_level" NOT NULL DEFAULT 'NORMAL',
    "is_success" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT NOT NULL,
    "ip_address" VARCHAR(45),
    "ip_location" VARCHAR(100),
    "user_agent" VARCHAR(255),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "archive_permissions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "can_view_list" BOOLEAN NOT NULL DEFAULT false,
    "can_search" BOOLEAN NOT NULL DEFAULT false,
    "can_download" BOOLEAN NOT NULL DEFAULT false,
    "can_upload" BOOLEAN NOT NULL DEFAULT false,
    "can_delete" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "archive_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "id" UUID NOT NULL,
    "setting_key" VARCHAR(80) NOT NULL,
    "setting_value" VARCHAR(255) NOT NULL,
    "description" VARCHAR(255),
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "code" VARCHAR(80) NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(255),
    "target_role" "notification_target_role" NOT NULL DEFAULT 'ALL',
    "default_enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_notification_preferences" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "preference_id" UUID NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "user_notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "districts_code_key" ON "districts"("code");

-- CreateIndex
CREATE UNIQUE INDEX "villages_code_key" ON "villages"("code");

-- CreateIndex
CREATE INDEX "villages_district_id_idx" ON "villages"("district_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_nik_hash_key" ON "users"("nik_hash");

-- CreateIndex
CREATE UNIQUE INDEX "users_username_key" ON "users"("username");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_number_key" ON "users"("phone_number");

-- CreateIndex
CREATE INDEX "users_role_idx" ON "users"("role");

-- CreateIndex
CREATE INDEX "users_village_id_idx" ON "users"("village_id");

-- CreateIndex
CREATE INDEX "operator_villages_village_id_idx" ON "operator_villages"("village_id");

-- CreateIndex
CREATE INDEX "operator_villages_assigned_by_idx" ON "operator_villages"("assigned_by");

-- CreateIndex
CREATE UNIQUE INDEX "operator_villages_user_id_village_id_key" ON "operator_villages"("user_id", "village_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_sessions_refresh_token_hash_key" ON "user_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "user_sessions_user_id_device_fingerprint_idx" ON "user_sessions"("user_id", "device_fingerprint");

-- CreateIndex
CREATE INDEX "otp_verifications_user_id_purpose_idx" ON "otp_verifications"("user_id", "purpose");

-- CreateIndex
CREATE UNIQUE INDEX "services_code_key" ON "services"("code");

-- CreateIndex
CREATE INDEX "services_parent_id_idx" ON "services"("parent_id");

-- CreateIndex
CREATE INDEX "services_updated_by_idx" ON "services"("updated_by");

-- CreateIndex
CREATE INDEX "service_requirements_service_id_idx" ON "service_requirements"("service_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_form_fields_service_id_field_key_key" ON "service_form_fields"("service_id", "field_key");

-- CreateIndex
CREATE UNIQUE INDEX "applications_ticket_number_key" ON "applications"("ticket_number");

-- CreateIndex
CREATE UNIQUE INDEX "applications_archive_register_number_key" ON "applications"("archive_register_number");

-- CreateIndex
CREATE INDEX "applications_applicant_nik_hash_idx" ON "applications"("applicant_nik_hash");

-- CreateIndex
CREATE INDEX "applications_status_idx" ON "applications"("status");

-- CreateIndex
CREATE INDEX "applications_print_status_idx" ON "applications"("print_status");

-- CreateIndex
CREATE INDEX "applications_service_id_idx" ON "applications"("service_id");

-- CreateIndex
CREATE INDEX "applications_village_id_idx" ON "applications"("village_id");

-- CreateIndex
CREATE INDEX "applications_citizen_user_id_idx" ON "applications"("citizen_user_id");

-- CreateIndex
CREATE INDEX "applications_submitted_by_opdes_id_idx" ON "applications"("submitted_by_opdes_id");

-- CreateIndex
CREATE INDEX "applications_assigned_opduk_id_idx" ON "applications"("assigned_opduk_id");

-- CreateIndex
CREATE INDEX "applications_created_at_idx" ON "applications"("created_at");

-- CreateIndex
CREATE INDEX "application_documents_application_id_idx" ON "application_documents"("application_id");

-- CreateIndex
CREATE INDEX "application_documents_requirement_id_idx" ON "application_documents"("requirement_id");

-- CreateIndex
CREATE INDEX "application_documents_uploaded_by_idx" ON "application_documents"("uploaded_by");

-- CreateIndex
CREATE INDEX "application_field_revisions_application_id_idx" ON "application_field_revisions"("application_id");

-- CreateIndex
CREATE INDEX "application_field_revisions_created_by_idx" ON "application_field_revisions"("created_by");

-- CreateIndex
CREATE INDEX "application_status_logs_application_id_idx" ON "application_status_logs"("application_id");

-- CreateIndex
CREATE INDEX "application_status_logs_actor_user_id_idx" ON "application_status_logs"("actor_user_id");

-- CreateIndex
CREATE INDEX "document_print_logs_application_id_idx" ON "document_print_logs"("application_id");

-- CreateIndex
CREATE INDEX "document_print_logs_document_id_idx" ON "document_print_logs"("document_id");

-- CreateIndex
CREATE INDEX "document_print_logs_user_id_idx" ON "document_print_logs"("user_id");

-- CreateIndex
CREATE INDEX "application_surveys_respondent_user_id_idx" ON "application_surveys"("respondent_user_id");

-- CreateIndex
CREATE INDEX "application_surveys_evaluated_opduk_id_idx" ON "application_surveys"("evaluated_opduk_id");

-- CreateIndex
CREATE UNIQUE INDEX "application_surveys_application_id_respondent_role_key" ON "application_surveys"("application_id", "respondent_role");

-- CreateIndex
CREATE INDEX "announcements_is_published_published_at_idx" ON "announcements"("is_published", "published_at");

-- CreateIndex
CREATE INDEX "announcements_created_by_idx" ON "announcements"("created_by");

-- CreateIndex
CREATE INDEX "audit_logs_user_id_idx" ON "audit_logs"("user_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_category_idx" ON "audit_logs"("action_category");

-- CreateIndex
CREATE INDEX "audit_logs_risk_level_idx" ON "audit_logs"("risk_level");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "archive_permissions_user_id_key" ON "archive_permissions"("user_id");

-- CreateIndex
CREATE INDEX "archive_permissions_updated_by_idx" ON "archive_permissions"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "system_settings_setting_key_key" ON "system_settings"("setting_key");

-- CreateIndex
CREATE INDEX "system_settings_updated_by_idx" ON "system_settings"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_code_key" ON "notification_preferences"("code");

-- CreateIndex
CREATE INDEX "notification_preferences_target_role_idx" ON "notification_preferences"("target_role");

-- CreateIndex
CREATE UNIQUE INDEX "user_notification_preferences_user_id_preference_id_key" ON "user_notification_preferences"("user_id", "preference_id");

-- AddForeignKey
ALTER TABLE "villages" ADD CONSTRAINT "villages_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operator_villages" ADD CONSTRAINT "operator_villages_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operator_villages" ADD CONSTRAINT "operator_villages_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "operator_villages" ADD CONSTRAINT "operator_villages_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "otp_verifications" ADD CONSTRAINT "otp_verifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "services" ADD CONSTRAINT "services_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requirements" ADD CONSTRAINT "service_requirements_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_form_fields" ADD CONSTRAINT "service_form_fields_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_village_id_fkey" FOREIGN KEY ("village_id") REFERENCES "villages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_citizen_user_id_fkey" FOREIGN KEY ("citizen_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_submitted_by_opdes_id_fkey" FOREIGN KEY ("submitted_by_opdes_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "applications" ADD CONSTRAINT "applications_assigned_opduk_id_fkey" FOREIGN KEY ("assigned_opduk_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_requirement_id_fkey" FOREIGN KEY ("requirement_id") REFERENCES "service_requirements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_field_revisions" ADD CONSTRAINT "application_field_revisions_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_field_revisions" ADD CONSTRAINT "application_field_revisions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_status_logs" ADD CONSTRAINT "application_status_logs_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_status_logs" ADD CONSTRAINT "application_status_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_print_logs" ADD CONSTRAINT "document_print_logs_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_print_logs" ADD CONSTRAINT "document_print_logs_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "application_documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_print_logs" ADD CONSTRAINT "document_print_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_surveys" ADD CONSTRAINT "application_surveys_application_id_fkey" FOREIGN KEY ("application_id") REFERENCES "applications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_surveys" ADD CONSTRAINT "application_surveys_respondent_user_id_fkey" FOREIGN KEY ("respondent_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "application_surveys" ADD CONSTRAINT "application_surveys_evaluated_opduk_id_fkey" FOREIGN KEY ("evaluated_opduk_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archive_permissions" ADD CONSTRAINT "archive_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archive_permissions" ADD CONSTRAINT "archive_permissions_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_notification_preferences" ADD CONSTRAINT "user_notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_notification_preferences" ADD CONSTRAINT "user_notification_preferences_preference_id_fkey" FOREIGN KEY ("preference_id") REFERENCES "notification_preferences"("id") ON DELETE CASCADE ON UPDATE CASCADE;
