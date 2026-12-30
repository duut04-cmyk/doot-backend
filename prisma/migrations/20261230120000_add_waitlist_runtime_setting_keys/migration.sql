-- Phase 24: persisted admin controls for waitlist registration and confirmation email delivery.
ALTER TYPE "PlatformRuntimeSettingKey" ADD VALUE IF NOT EXISTS 'WAITLIST_REGISTRATION_ENABLED';
ALTER TYPE "PlatformRuntimeSettingKey" ADD VALUE IF NOT EXISTS 'WAITLIST_CONFIRMATION_EMAIL_ENABLED';
