CREATE TABLE public.phone_otps (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), mobile text NOT NULL,
 code_hash text NOT NULL, ip text, attempts integer NOT NULL DEFAULT 0,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now() + interval '10 minutes', consumed_at timestamptz
);
GRANT ALL ON public.phone_otps TO service_role;
ALTER TABLE public.phone_otps ENABLE ROW LEVEL SECURITY;
CREATE INDEX phone_otps_mobile_created_idx ON public.phone_otps(mobile, created_at DESC);
CREATE INDEX phone_otps_created_idx ON public.phone_otps(created_at);
CREATE INDEX phone_otps_ip_created_idx ON public.phone_otps(ip, created_at DESC);
CREATE FUNCTION public.request_phone_otp(_mobile text, _code_hash text, _ip text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('phone_otp_global'));
 IF _mobile !~ '^[6-9][0-9]{9}$' OR length(_code_hash) <> 64 THEN RAISE EXCEPTION 'Invalid OTP request'; END IF;
 DELETE FROM public.phone_otps WHERE created_at < now() - interval '1 day';
 IF EXISTS(SELECT 1 FROM public.phone_otps WHERE mobile=_mobile AND created_at>now()-interval '60 seconds') THEN RETURN jsonb_build_object('status','wait'); END IF;
 IF (SELECT count(*) FROM public.phone_otps WHERE mobile=_mobile AND created_at>now()-interval '1 hour')>=5 THEN RETURN jsonb_build_object('status','limit'); END IF;
 IF coalesce(_ip,'')<>'' AND (SELECT count(*) FROM public.phone_otps WHERE ip=_ip AND created_at>now()-interval '1 hour')>=15 THEN RETURN jsonb_build_object('status','limit'); END IF;
 IF (SELECT count(*) FROM public.phone_otps WHERE created_at>now()-interval '1 hour')>=300 THEN RETURN jsonb_build_object('status','busy'); END IF;
 UPDATE public.phone_otps SET consumed_at=now() WHERE mobile=_mobile AND consumed_at IS NULL;
 INSERT INTO public.phone_otps(mobile,code_hash,ip) VALUES(_mobile,_code_hash,nullif(_ip,'')) RETURNING id INTO _id;
 RETURN jsonb_build_object('status','ok','id',_id);
END; $$;
CREATE FUNCTION public.verify_phone_otp(_mobile text, _code_hash text, _consume boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _row public.phone_otps;
BEGIN
 SELECT * INTO _row FROM public.phone_otps WHERE mobile=_mobile AND consumed_at IS NULL AND expires_at>now() ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
 IF _row.id IS NULL THEN RETURN 'expired'; END IF;
 IF _row.attempts>=5 THEN RETURN 'locked'; END IF;
 IF _row.code_hash<>_code_hash THEN UPDATE public.phone_otps SET attempts=attempts+1 WHERE id=_row.id; RETURN 'wrong'; END IF;
 IF _consume THEN UPDATE public.phone_otps SET consumed_at=now() WHERE id=_row.id; END IF;
 RETURN 'ok';
END; $$;
CREATE FUNCTION public.cancel_phone_otp(_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE public.phone_otps SET consumed_at=now() WHERE id=_id;
$$;
CREATE FUNCTION public.phone_login_user_id(_email text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT id FROM auth.users WHERE lower(email)=lower(_email) LIMIT 1;
$$;
REVOKE EXECUTE ON FUNCTION public.request_phone_otp(text,text,text) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.verify_phone_otp(text,text,boolean) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.cancel_phone_otp(uuid) FROM PUBLIC,anon,authenticated;
REVOKE EXECUTE ON FUNCTION public.phone_login_user_id(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.request_phone_otp(text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_phone_otp(text,text,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.cancel_phone_otp(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.phone_login_user_id(text) TO service_role;