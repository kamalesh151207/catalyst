-- =============================================================================
-- Migration 005: Account Types (user | company) and Contact Number
-- =============================================================================

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS contact_number VARCHAR(40) NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS account_type VARCHAR(20) NOT NULL DEFAULT 'company'
    CHECK (account_type IN ('user', 'company'));
