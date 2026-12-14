ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS auto_upi_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.wallet_deposits ADD COLUMN IF NOT EXISTS auto_approved boolean NOT NULL DEFAULT false;

CREATE TABLE public.upi_reader_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash text NOT NULL UNIQUE,
  label text NOT NULL DEFAULT '',
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz,
  revoked_at timestamptz
);
GRANT SELECT (id, label, created_at, last_seen_at, revoked_at) ON public.upi_reader_devices TO authenticated;
GRANT ALL ON public.upi_reader_devices TO service_role;
ALTER TABLE public.upi_reader_devices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin reads reader devices" ON public.upi_reader_devices FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TABLE public.upi_credits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  utr text,
  amount_paise integer NOT NULL CHECK (amount_paise > 0),
  sender text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'unmatched' CHECK (status IN ('unmatched','matched')),
  deposit_code text,
  device_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  matched_at timestamptz
);
CREATE UNIQUE INDEX upi_credits_utr_unique ON public.upi_credits (lower(utr)) WHERE utr IS NOT NULL;
CREATE INDEX upi_credits_created_idx ON public.upi_credits (created_at DESC);
CREATE INDEX wallet_deposits_open_amount_idx ON public.wallet_deposits (amount) WHERE status = 'awaiting_payment';
GRANT SELECT ON public.upi_credits TO authenticated;
GRANT ALL ON public.upi_credits TO service_role;
ALTER TABLE public.upi_credits ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin reads bank credits" ON public.upi_credits FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- Internal: credit the wallet for a deposit proven by a bank message.
CREATE OR REPLACE FUNCTION public.approve_deposit_from_credit(_code text, _credit uuid, _utr text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.wallet_deposits;
BEGIN
  UPDATE public.wallet_deposits
     SET status = 'approved', utr = coalesce(utr, _utr), auto_approved = true, reviewed_at = now(),
         submitted_at = coalesce(submitted_at, now()), admin_note = 'Bank SMS se apne aap verify hua'
   WHERE code = _code AND status IN ('awaiting_payment','pending')
   RETURNING * INTO r;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deposit approve nahi ho sakta'; END IF;
  UPDATE public.profiles SET wallet_balance = wallet_balance + r.amount WHERE id = r.user_id;
  INSERT INTO public.transactions (type, amount, customer_id, reference, note)
  VALUES ('wallet_deposit', r.amount, r.user_id, r.utr, r.code);
  UPDATE public.upi_credits SET status = 'matched', deposit_code = r.code, matched_at = now() WHERE id = _credit;
END $$;
REVOKE EXECUTE ON FUNCTION public.approve_deposit_from_credit(text, uuid, text) FROM PUBLIC, anon, authenticated;

-- Called only by the server after it has checked the reader phone's key.
CREATE OR REPLACE FUNCTION public.record_upi_credit(_token_hash text, _sender text, _body text, _amount_paise integer, _utr text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE dev uuid; cid uuid; d public.wallet_deposits; n integer; ref text := nullif(trim(coalesce(_utr, '')), '');
BEGIN
  SELECT id INTO dev FROM public.upi_reader_devices WHERE token_hash = _token_hash AND revoked_at IS NULL;
  IF dev IS NULL THEN RETURN 'unauthorized'; END IF;
  UPDATE public.upi_reader_devices SET last_seen_at = now() WHERE id = dev;
  IF coalesce(_amount_paise, 0) <= 0 THEN RETURN 'ignored'; END IF;

  PERFORM pg_advisory_xact_lock(hashtext('upi_credit_match'));
  IF ref IS NOT NULL AND EXISTS (SELECT 1 FROM public.upi_credits WHERE lower(utr) = lower(ref)) THEN RETURN 'duplicate'; END IF;
  INSERT INTO public.upi_credits (utr, amount_paise, sender, body, device_id)
  VALUES (ref, _amount_paise, left(coalesce(_sender, ''), 30), left(coalesce(_body, ''), 500), dev)
  RETURNING id INTO cid;

  IF ref IS NULL OR _amount_paise % 100 <> 0 THEN RETURN 'unmatched'; END IF;
  IF NOT coalesce((SELECT auto_upi_enabled FROM public.app_settings WHERE id = 1), false) THEN RETURN 'unmatched'; END IF;

  -- 1. The customer already typed this reference number.
  SELECT * INTO d FROM public.wallet_deposits WHERE lower(utr) = lower(ref) AND status <> 'rejected' FOR UPDATE;
  IF FOUND THEN
    IF d.status = 'pending' AND d.amount * 100 = _amount_paise THEN
      PERFORM public.approve_deposit_from_credit(d.code, cid, ref);
      RETURN 'matched';
    END IF;
    RETURN 'unmatched';
  END IF;

  -- 2. Exactly one open deposit is waiting for this amount.
  SELECT count(*) INTO n FROM public.wallet_deposits
   WHERE status = 'awaiting_payment' AND amount * 100 = _amount_paise AND expires_at > now() - interval '3 minutes';
  IF n = 1 THEN
    SELECT * INTO d FROM public.wallet_deposits
     WHERE status = 'awaiting_payment' AND amount * 100 = _amount_paise AND expires_at > now() - interval '3 minutes' FOR UPDATE;
    PERFORM public.approve_deposit_from_credit(d.code, cid, ref);
    RETURN 'matched';
  END IF;
  RETURN 'unmatched';
END $$;
REVOKE EXECUTE ON FUNCTION public.record_upi_credit(text, text, text, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_upi_credit(text, text, text, integer, text) TO service_role;

-- Customer types the reference number: approve at once when the bank message already arrived.
CREATE OR REPLACE FUNCTION public.submit_deposit_utr(_code text, _utr text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.wallet_deposits; c public.upi_credits;
BEGIN
  SELECT * INTO r FROM public.wallet_deposits WHERE code = _code AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Deposit nahi mila'; END IF;
  IF r.status <> 'awaiting_payment' THEN RAISE EXCEPTION 'Yeh deposit already submit/expire ho chuka hai'; END IF;
  IF r.expires_at < now() THEN RAISE EXCEPTION '10 minute ka samay khatam ho gaya'; END IF;
  IF trim(_utr) !~ '^[A-Za-z0-9]{8,30}$' THEN RAISE EXCEPTION 'Sahi transaction ID / UTR likhein (8-30 letters/numbers)'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('upi_credit_match'));
  IF EXISTS (SELECT 1 FROM public.wallet_deposits WHERE lower(utr) = lower(trim(_utr)) AND status <> 'rejected') THEN RAISE EXCEPTION 'Yeh transaction ID pehle hi use ho chuki hai'; END IF;
  UPDATE public.wallet_deposits SET utr = trim(_utr), status = 'pending', submitted_at = now() WHERE code = _code;
  IF coalesce((SELECT auto_upi_enabled FROM public.app_settings WHERE id = 1), false) THEN
    SELECT * INTO c FROM public.upi_credits
     WHERE lower(utr) = lower(trim(_utr)) AND status = 'unmatched' AND amount_paise = r.amount * 100 FOR UPDATE;
    IF FOUND THEN PERFORM public.approve_deposit_from_credit(_code, c.id, c.utr); END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_register_upi_reader(_token_hash text, _label text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
  IF coalesce(_token_hash, '') !~ '^[0-9a-f]{64}$' THEN RAISE EXCEPTION 'Invalid reader key'; END IF;
  UPDATE public.upi_reader_devices SET revoked_at = now() WHERE revoked_at IS NULL;
  INSERT INTO public.upi_reader_devices (token_hash, label, created_by)
  VALUES (_token_hash, left(trim(coalesce(_label, '')), 80), auth.uid());
END $$;

CREATE OR REPLACE FUNCTION public.admin_revoke_upi_reader() RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.upi_reader_devices SET revoked_at = now() WHERE revoked_at IS NULL;
END $$;

CREATE OR REPLACE FUNCTION public.admin_set_auto_upi(_enabled boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN RAISE EXCEPTION 'Admin access required'; END IF;
  UPDATE public.app_settings SET auto_upi_enabled = coalesce(_enabled, false), updated_at = now() WHERE id = 1;
END $$;

REVOKE EXECUTE ON FUNCTION public.admin_register_upi_reader(text, text), public.admin_revoke_upi_reader(), public.admin_set_auto_upi(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_register_upi_reader(text, text), public.admin_revoke_upi_reader(), public.admin_set_auto_upi(boolean) TO authenticated;