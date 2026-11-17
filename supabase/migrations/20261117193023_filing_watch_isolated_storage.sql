-- Filing Watch durable storage (applied to Supabase project "13F dashboard").
-- Before running on a NEW project, replace <SHA256_HEX_OF_FILING_WATCH_DB_TOKEN> with:
--   printf '%s' "$FILING_WATCH_DB_TOKEN" | sha256sum
-- The real token stays only in .env / host secrets and is never committed.

CREATE SCHEMA IF NOT EXISTS filing_watch_private;
REVOKE ALL ON SCHEMA filing_watch_private FROM PUBLIC, anon, authenticated;

CREATE TABLE filing_watch_private.backend_access (id text PRIMARY KEY, token_hash text NOT NULL);
INSERT INTO filing_watch_private.backend_access VALUES ('backend', '<SHA256_HEX_OF_FILING_WATCH_DB_TOKEN>');

CREATE TABLE public.filing_watch_records (
  scope text NOT NULL,
  name text NOT NULL,
  payload jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, name)
);
ALTER TABLE public.filing_watch_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.filing_watch_records FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.filing_watch_rpc(p_token text, p_action text, p_scope text, p_name text DEFAULT '', p_payload jsonb DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM filing_watch_private.backend_access
    WHERE id = 'backend'
      AND token_hash = pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8')), 'hex')
  ) THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;
  IF p_action = 'get' THEN
    SELECT payload INTO result FROM public.filing_watch_records WHERE scope = p_scope AND name = p_name;
    RETURN result;
  ELSIF p_action = 'set' THEN
    IF p_scope = '' OR p_name = '' OR p_payload IS NULL THEN RAISE EXCEPTION 'Invalid record'; END IF;
    INSERT INTO public.filing_watch_records(scope, name, payload) VALUES (p_scope, p_name, p_payload)
    ON CONFLICT (scope, name) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now();
    RETURN '{"ok":true}'::jsonb;
  ELSIF p_action = 'list' THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('name', name, 'payload', payload)), '[]'::jsonb) INTO result
    FROM public.filing_watch_records WHERE scope = p_scope AND name <> 'workspace';
    RETURN result;
  ELSE
    RAISE EXCEPTION 'Unsupported action';
  END IF;
END; $$;

REVOKE ALL ON FUNCTION public.filing_watch_rpc(text, text, text, text, jsonb) FROM PUBLIC, authenticated;
GRANT EXECUTE ON FUNCTION public.filing_watch_rpc(text, text, text, text, jsonb) TO anon;
