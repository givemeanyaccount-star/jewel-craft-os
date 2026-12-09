CREATE TABLE public.cash_book_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_no text NOT NULL UNIQUE,
  entry_date date NOT NULL,
  direction text NOT NULL CHECK (direction IN ('in','out')),
  kind text NOT NULL CHECK (kind IN ('expense','party_payment','transfer','other')),
  category text NOT NULL,
  instrument text NOT NULL CHECK (instrument IN ('cash','cheque','bank_transfer','esewa','khalti','fonepay','other')),
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  party_name text,
  supplier_id uuid REFERENCES public.suppliers(id),
  purchase_id uuid REFERENCES public.purchases(id),
  cheque_no text,
  cheque_bank text,
  reference text,
  notes text,
  created_by uuid,
  created_by_email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by uuid,
  voided_by_email text,
  void_reason text
);
CREATE INDEX cash_book_entries_entry_date_idx ON public.cash_book_entries (entry_date);
CREATE INDEX cash_book_entries_supplier_id_idx ON public.cash_book_entries (supplier_id);
CREATE INDEX cash_book_entries_purchase_id_idx ON public.cash_book_entries (purchase_id);
CREATE INDEX cash_book_entries_kind_idx ON public.cash_book_entries (kind, entry_date);

GRANT SELECT ON public.cash_book_entries TO authenticated;
GRANT ALL ON public.cash_book_entries TO service_role;
ALTER TABLE public.cash_book_entries ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cash book read entries" ON public.cash_book_entries FOR SELECT TO authenticated
  USING (public.user_has_permission(auth.uid(), 'cashbook_view') OR public.user_has_permission(auth.uid(), 'cashbook_manage'));

CREATE POLICY "cash book read purchases" ON public.purchases FOR SELECT TO authenticated
  USING (public.user_has_permission(auth.uid(), 'cashbook_view'));
CREATE POLICY "cash book read purchase items" ON public.purchase_items FOR SELECT TO authenticated
  USING (public.user_has_permission(auth.uid(), 'cashbook_view'));
CREATE POLICY "cash book read suppliers" ON public.suppliers FOR SELECT TO authenticated
  USING (public.user_has_permission(auth.uid(), 'cashbook_view'));
CREATE POLICY "cash book read karigar payments" ON public.karigar_payments FOR SELECT TO authenticated
  USING (public.user_has_permission(auth.uid(), 'cashbook_view'));

INSERT INTO public.role_permissions (role, permission, allowed) VALUES
  ('admin', 'cashbook_view', true), ('admin', 'cashbook_manage', true),
  ('manager', 'cashbook_view', true), ('manager', 'cashbook_manage', true),
  ('accountant', 'cashbook_view', true), ('accountant', 'cashbook_manage', true)
ON CONFLICT (role, permission) DO NOTHING;

CREATE OR REPLACE FUNCTION public.record_cash_book_entry(_entry jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _id uuid;
  _no text;
  _date date := (_entry->>'entry_date')::date;
  _dir text := _entry->>'direction';
  _kind text := _entry->>'kind';
  _cat text := nullif(btrim(_entry->>'category'), '');
  _ins text := _entry->>'instrument';
  _amt numeric := round((_entry->>'amount')::numeric, 2);
  _sup uuid := nullif(_entry->>'supplier_id', '')::uuid;
  _pur uuid := nullif(_entry->>'purchase_id', '')::uuid;
  _party text := nullif(btrim(_entry->>'party_name'), '');
  _pur_sup uuid;
  _today date := (now() AT TIME ZONE 'Asia/Kathmandu')::date;
BEGIN
  IF _uid IS NULL OR NOT public.user_has_permission(_uid, 'cashbook_manage') THEN
    RAISE EXCEPTION 'You are not allowed to record cash book entries';
  END IF;
  IF _date IS NULL THEN RAISE EXCEPTION 'Choose the entry date'; END IF;
  IF _date > _today THEN RAISE EXCEPTION 'Entry date cannot be in the future'; END IF;
  IF _amt IS NULL OR _amt <= 0 THEN RAISE EXCEPTION 'Enter an amount above zero'; END IF;
  IF _cat IS NULL THEN RAISE EXCEPTION 'Choose what the entry is for'; END IF;
  IF _dir IS NULL OR _dir NOT IN ('in','out') THEN RAISE EXCEPTION 'Choose money in or money out'; END IF;
  IF _kind IS NULL OR _kind NOT IN ('expense','party_payment','transfer','other') THEN RAISE EXCEPTION 'Unknown entry type'; END IF;
  IF _ins IS NULL OR _ins NOT IN ('cash','cheque','bank_transfer','esewa','khalti','fonepay','other') THEN RAISE EXCEPTION 'Choose how it was paid'; END IF;

  PERFORM public.rollover_fiscal_books();
  IF EXISTS (SELECT 1 FROM public.fiscal_years WHERE closed_at IS NOT NULL AND _date BETWEEN starts_on AND ends_on) THEN
    RAISE EXCEPTION 'Fiscal year is closed; record changes in the current year';
  END IF;

  IF _kind IN ('expense','party_payment') AND _dir <> 'out' THEN
    RAISE EXCEPTION 'Expenses and party payments are money out';
  END IF;
  IF _kind = 'transfer' AND NOT (
       (_cat = 'cash_to_bank' AND _dir = 'out' AND _ins = 'cash')
    OR (_cat = 'bank_to_cash' AND _dir = 'in' AND _ins = 'cash')
    OR (_cat = 'cheque_deposit' AND _dir = 'out' AND _ins = 'cheque')) THEN
    RAISE EXCEPTION 'Unknown bank transfer type';
  END IF;

  IF _pur IS NOT NULL THEN
    SELECT supplier_id INTO _pur_sup FROM public.purchases WHERE id = _pur;
    IF NOT FOUND THEN RAISE EXCEPTION 'Purchase not found'; END IF;
    IF _sup IS NULL THEN _sup := _pur_sup; END IF;
  END IF;
  IF _kind = 'party_payment' AND _sup IS NULL AND _pur IS NULL THEN
    RAISE EXCEPTION 'Choose the party being paid';
  END IF;
  IF _sup IS NOT NULL THEN
    SELECT coalesce(_party, name) INTO _party FROM public.suppliers WHERE id = _sup;
    IF NOT FOUND THEN RAISE EXCEPTION 'Party not found'; END IF;
  END IF;

  _no := public.next_document_number('CB', 5);

  INSERT INTO public.cash_book_entries (entry_no, entry_date, direction, kind, category, instrument, amount,
    party_name, supplier_id, purchase_id, cheque_no, cheque_bank, reference, notes, created_by, created_by_email)
  VALUES (_no, _date, _dir, _kind, left(_cat, 80), _ins, _amt, left(_party, 200), _sup, _pur,
    CASE WHEN _ins = 'cheque' THEN left(nullif(btrim(_entry->>'cheque_no'), ''), 60) END,
    CASE WHEN _ins = 'cheque' THEN left(nullif(btrim(_entry->>'cheque_bank'), ''), 120) END,
    left(nullif(btrim(_entry->>'reference'), ''), 120),
    left(nullif(btrim(_entry->>'notes'), ''), 1000),
    _uid, (SELECT email FROM auth.users WHERE id = _uid))
  RETURNING id INTO _id;

  IF _pur IS NOT NULL THEN
    UPDATE public.purchases p SET payment_status = CASE WHEN s.paid <= 0 THEN 'unpaid' WHEN s.paid >= p.total_amount THEN 'paid' ELSE 'partial' END,
      updated_at = now()
    FROM (SELECT coalesce(sum(amount), 0) AS paid FROM public.cash_book_entries WHERE purchase_id = _pur AND voided_at IS NULL) s
    WHERE p.id = _pur;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, details)
  VALUES (_uid, (SELECT email FROM auth.users WHERE id = _uid), 'cash_entry_recorded',
    jsonb_build_object('entry_no', _no, 'entry_date', _date, 'direction', _dir, 'kind', _kind, 'category', _cat,
      'instrument', _ins, 'amount', _amt, 'party', _party));
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.void_cash_book_entry(_id uuid, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid();
  _row public.cash_book_entries%ROWTYPE;
  _why text := nullif(btrim(_reason), '');
BEGIN
  IF _uid IS NULL OR NOT public.user_has_permission(_uid, 'cashbook_manage') THEN
    RAISE EXCEPTION 'You are not allowed to cancel cash book entries';
  END IF;
  IF _why IS NULL OR length(_why) < 3 THEN RAISE EXCEPTION 'Give a reason for cancelling this entry'; END IF;
  SELECT * INTO _row FROM public.cash_book_entries WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Entry not found'; END IF;
  IF _row.voided_at IS NOT NULL THEN RAISE EXCEPTION 'This entry is already cancelled'; END IF;

  PERFORM public.rollover_fiscal_books();
  IF EXISTS (SELECT 1 FROM public.fiscal_years WHERE closed_at IS NOT NULL AND _row.entry_date BETWEEN starts_on AND ends_on) THEN
    RAISE EXCEPTION 'Fiscal year is closed; record changes in the current year';
  END IF;

  UPDATE public.cash_book_entries SET voided_at = now(), voided_by = _uid,
    voided_by_email = (SELECT email FROM auth.users WHERE id = _uid), void_reason = left(_why, 500)
  WHERE id = _id;

  IF _row.purchase_id IS NOT NULL THEN
    UPDATE public.purchases p SET payment_status = CASE WHEN s.paid <= 0 THEN 'unpaid' WHEN s.paid >= p.total_amount THEN 'paid' ELSE 'partial' END,
      updated_at = now()
    FROM (SELECT coalesce(sum(amount), 0) AS paid FROM public.cash_book_entries WHERE purchase_id = _row.purchase_id AND voided_at IS NULL) s
    WHERE p.id = _row.purchase_id;
  END IF;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, details)
  VALUES (_uid, (SELECT email FROM auth.users WHERE id = _uid), 'cash_entry_cancelled',
    jsonb_build_object('entry_no', _row.entry_no, 'entry_date', _row.entry_date, 'direction', _row.direction,
      'kind', _row.kind, 'amount', _row.amount, 'party', _row.party_name, 'reason', left(_why, 500)));
END $$;

REVOKE EXECUTE ON FUNCTION public.record_cash_book_entry(jsonb) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.void_cash_book_entry(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.record_cash_book_entry(jsonb) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.void_cash_book_entry(uuid, text) TO authenticated, service_role;