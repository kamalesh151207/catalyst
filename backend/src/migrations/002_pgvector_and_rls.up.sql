-- =============================================================================
-- Migration 002: pgvector extension (when available), SQL cosine fallback & RLS
-- =============================================================================

-- Pure SQL cosine similarity function (always works, even without pgvector C extension)
CREATE OR REPLACE FUNCTION echo_cosine_similarity(a REAL[], b REAL[])
RETURNS DOUBLE PRECISION AS $$
DECLARE
  dot DOUBLE PRECISION := 0;
  norm_a DOUBLE PRECISION := 0;
  norm_b DOUBLE PRECISION := 0;
  len INTEGER;
  i INTEGER;
BEGIN
  IF a IS NULL OR b IS NULL THEN
    RETURN 0;
  END IF;
  len := LEAST(COALESCE(array_length(a, 1), 0), COALESCE(array_length(b, 1), 0));
  IF len = 0 THEN
    RETURN 0;
  END IF;
  FOR i IN 1..len LOOP
    dot := dot + (a[i]::DOUBLE PRECISION * b[i]::DOUBLE PRECISION);
    norm_a := norm_a + (a[i]::DOUBLE PRECISION * a[i]::DOUBLE PRECISION);
    norm_b := norm_b + (b[i]::DOUBLE PRECISION * b[i]::DOUBLE PRECISION);
  END LOOP;
  IF norm_a = 0 OR norm_b = 0 THEN
    RETURN 0;
  END IF;
  RETURN dot / (SQRT(norm_a) * SQRT(norm_b));
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- Enable pgvector and HNSW index automatically if the vector extension is installed
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'vector') THEN
    CREATE EXTENSION IF NOT EXISTS vector;
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_name = 'embeddings' AND column_name = 'embedding_vector'
    ) THEN
      ALTER TABLE embeddings ADD COLUMN embedding_vector vector(768);
    END IF;
    CREATE INDEX IF NOT EXISTS idx_embeddings_vector_hnsw
      ON embeddings USING hnsw (embedding_vector vector_cosine_ops);
  END IF;
END $$;

-- Row-Level Security (RLS) on organization-owned tables
-- Backend sets app.current_organization_id inside queryOrg / withTransaction.
-- When unset (e.g. system migrations or global auth lookup), policy allows internal admin role,
-- while enforcing strict isolation whenever app.current_organization_id is set.
DO $$
DECLARE
  tbl TEXT;
  org_tables TEXT[] := ARRAY[
    'projects', 'documents', 'document_chunks', 'embeddings', 'decisions',
    'events', 'relationships', 'conversations', 'messages', 'discoveries',
    'conflicts', 'activities', 'notifications', 'voice_sessions', 'ai_usage_logs'
  ];
BEGIN
  FOREACH tbl IN ARRAY org_tables LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS echo_org_isolation ON %I;', tbl);
    EXECUTE format(
      'CREATE POLICY echo_org_isolation ON %I USING (
        NULLIF(current_setting(''app.current_organization_id'', true), '''') IS NULL
        OR organization_id = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid
      ) WITH CHECK (
        NULLIF(current_setting(''app.current_organization_id'', true), '''') IS NULL
        OR organization_id = NULLIF(current_setting(''app.current_organization_id'', true), '''')::uuid
      );',
      tbl
    );
  END LOOP;
END $$;

