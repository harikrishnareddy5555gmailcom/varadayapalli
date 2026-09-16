-- 1️⃣ Helper RPC function to find the real registered email by mobile number for fallback authentication
CREATE OR REPLACE FUNCTION public.get_login_email_by_mobile(_mobile_number text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT email
  FROM public.profiles p
  WHERE p.mobile_number = regexp_replace(_mobile_number, '\D', '', 'g')
  LIMIT 1;
$function$;

REVOKE ALL ON FUNCTION public.get_login_email_by_mobile(text) FROM public;
GRANT EXECUTE ON FUNCTION public.get_login_email_by_mobile(text) TO anon, authenticated;

-- 2️⃣ Automatic confirmation & format trigger on auth.users so NO user is EVER blocked by unconfirmed email
CREATE OR REPLACE FUNCTION public.auto_confirm_and_format_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mobile text;
BEGIN
  -- Auto-confirm email so Supabase Auth NEVER blocks users with "Email not confirmed" or "Invalid credentials"
  IF NEW.email_confirmed_at IS NULL THEN
    NEW.email_confirmed_at := NOW();
  END IF;

  -- Ensure phone-based auth email if mobile number is present
  v_mobile := regexp_replace(COALESCE(NEW.raw_user_meta_data->>'mobile_number', ''), '\D', '', 'g');
  IF length(v_mobile) = 10 AND NEW.email NOT LIKE '%@villageconnect.app' THEN
    NEW.email := v_mobile || '@villageconnect.app';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_auto_confirm_and_format_user ON auth.users;
CREATE TRIGGER trigger_auto_confirm_and_format_user
  BEFORE INSERT OR UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.auto_confirm_and_format_user();

-- 3️⃣ Confirm existing users and sync mobile emails
UPDATE auth.users
SET email_confirmed_at = COALESCE(email_confirmed_at, NOW())
WHERE email_confirmed_at IS NULL;

UPDATE auth.users u
SET 
  email = regexp_replace(p.mobile_number, '\D', '', 'g') || '@villageconnect.app',
  email_confirmed_at = COALESCE(u.email_confirmed_at, NOW()),
  updated_at = NOW()
FROM public.profiles p
WHERE u.id = p.user_id
  AND p.mobile_number IS NOT NULL
  AND length(regexp_replace(p.mobile_number, '\D', '', 'g')) = 10
  AND u.email NOT LIKE '%@villageconnect.app';