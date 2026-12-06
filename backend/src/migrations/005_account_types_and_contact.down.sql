ALTER TABLE users
  DROP COLUMN IF EXISTS account_type,
  DROP COLUMN IF EXISTS contact_number;
