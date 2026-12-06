-- Rollback Migration 002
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
    EXECUTE format('DROP POLICY IF EXISTS echo_org_isolation ON %I;', tbl);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

DROP INDEX IF EXISTS idx_embeddings_vector_hnsw;
ALTER TABLE embeddings DROP COLUMN IF EXISTS embedding_vector;
DROP FUNCTION IF EXISTS echo_cosine_similarity(REAL[], REAL[]);

