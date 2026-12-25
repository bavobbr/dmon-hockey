-- Minimal copy of the live schema that the migrations under test touch.
-- Mirrors supabase/migrations up to 20260823122755, including Supabase's
-- default privileges, so missing REVOKEs show up here.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;

CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'member');
CREATE TABLE public.user_roles (user_id uuid PRIMARY KEY, role public.app_role NOT NULL);
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.has_role(_user_id uuid, _role public.app_role) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public' AS
  $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role) $$;
INSERT INTO public.user_roles VALUES
  ('00000000-0000-0000-0000-00000000000a', 'admin'),
  ('00000000-0000-0000-0000-00000000000b', 'moderator'),
  ('00000000-0000-0000-0000-00000000000c', 'member');

CREATE TABLE public.teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, division text, age_group text,
  description text, season text, active boolean DEFAULT true, created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(), coach text, team_manager text,
  twizzit_id bigint UNIQUE, image_url text, raw jsonb);
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone can view active teams" ON public.teams FOR SELECT
  USING (active = true OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins and moderators can manage teams" ON public.teams FOR ALL
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'moderator'));

CREATE TABLE public.twizzit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), twizzit_id bigint UNIQUE NOT NULL, name text NOT NULL,
  groups jsonb, contacts jsonb, resources jsonb, raw jsonb);

CREATE TABLE public.board_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, position text NOT NULL, bio text,
  photo_url text, email text, phone text, order_index integer DEFAULT 0, active boolean DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.board_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can manage board members" ON public.board_members FOR ALL
  USING (public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Public can view basic board member information" ON public.board_members FOR SELECT
  USING (active = true);
CREATE VIEW public.board_members_public WITH (security_invoker = on) AS
  SELECT id, name, position, bio, photo_url, order_index, created_at, updated_at
  FROM public.board_members WHERE active = true ORDER BY order_index;

REVOKE ALL ON public.teams, public.twizzit_events, public.board_members, public.board_members_public,
  public.user_roles FROM anon, authenticated;
GRANT SELECT ON public.teams, public.twizzit_events, public.board_members, public.board_members_public TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teams, public.twizzit_events, public.board_members,
  public.user_roles TO authenticated;
GRANT SELECT ON public.board_members_public TO authenticated;

CREATE SCHEMA storage;
GRANT USAGE ON SCHEMA storage TO anon, authenticated, service_role;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean,
  file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text, name text);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
GRANT ALL ON storage.objects, storage.buckets TO anon, authenticated, service_role;
INSERT INTO storage.buckets VALUES
  ('announcement-images', 'announcement-images', true), ('sponsor-logos', 'sponsor-logos', true);
CREATE POLICY "Authenticated users can upload announcement images" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'announcement-images' AND auth.role() = 'authenticated');
CREATE POLICY "Users can update their own announcement images" ON storage.objects FOR UPDATE
  USING (bucket_id = 'announcement-images' AND auth.role() = 'authenticated');
CREATE POLICY "Users can delete their own announcement images" ON storage.objects FOR DELETE
  USING (bucket_id = 'announcement-images' AND auth.role() = 'authenticated');
CREATE POLICY "Admins can upload sponsor logos" ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'sponsor-logos' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can update sponsor logos" ON storage.objects FOR UPDATE
  USING (bucket_id = 'sponsor-logos' AND public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Admins can delete sponsor logos" ON storage.objects FOR DELETE
  USING (bucket_id = 'sponsor-logos' AND public.has_role(auth.uid(), 'admin'));

-- Test helpers. They run with the rights of the current role.
CREATE SCHEMA test;
GRANT USAGE ON SCHEMA test TO PUBLIC;
CREATE FUNCTION test.fails(_sql text, _state text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  BEGIN
    EXECUTE _sql;
  EXCEPTION WHEN OTHERS THEN
    IF _state <> '*' AND SQLSTATE <> _state THEN
      RAISE EXCEPTION 'expected % but got % (%) from: %', _state, SQLSTATE, SQLERRM, _sql;
    END IF;
    RETURN;
  END;
  RAISE EXCEPTION 'expected failure % but it succeeded: %', _state, _sql;
END $$;
CREATE FUNCTION test.eq(_label text, _got anyelement, _want anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  IF _got IS DISTINCT FROM _want THEN RAISE EXCEPTION '%: got %, want %', _label, _got, _want; END IF;
END $$;
CREATE FUNCTION test.affected(_sql text) RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE n bigint; BEGIN EXECUTE _sql; GET DIAGNOSTICS n = ROW_COUNT; RETURN n; END $$;
