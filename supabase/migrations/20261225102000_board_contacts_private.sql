-- Email and phone of board members are for admins only. Row policies cannot hide
-- columns, so the public columns are granted one by one.
-- A column added later is private until it is added to this GRANT.
REVOKE SELECT ON public.board_members FROM anon, authenticated;
GRANT SELECT (id, name, position, bio, photo_url, order_index, active, created_at, updated_at)
  ON public.board_members TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_board_members()
RETURNS SETOF public.board_members
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT COALESCE(public.has_role(auth.uid(), 'admin'), false) THEN
    RAISE EXCEPTION 'Only admins can read board member contact details' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT * FROM public.board_members;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_board_members() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_board_members() TO authenticated;
