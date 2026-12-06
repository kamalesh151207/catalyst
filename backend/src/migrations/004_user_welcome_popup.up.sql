-- Migration 004: Track first-login welcome popup per user
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS has_seen_welcome_popup BOOLEAN NOT NULL DEFAULT FALSE;

