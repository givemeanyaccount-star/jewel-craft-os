CREATE OR REPLACE FUNCTION public.guard_closed_fiscal_book()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE old_date date; new_date date; doc jsonb; prev jsonb;
  link_keys text[] := ARRAY['created_by','processed_by','voided_by','changed_by','updated_at'];
BEGIN
 PERFORM rollover_fiscal_books();
 IF TG_OP<>'INSERT' THEN prev:=to_jsonb(OLD); END IF;
 IF TG_OP<>'DELETE' THEN doc:=to_jsonb(NEW); END IF;
 IF TG_TABLE_NAME='invoices' THEN old_date:=(OLD.issued_at AT TIME ZONE 'Asia/Kathmandu')::date; IF TG_OP<>'DELETE' THEN new_date:=(NEW.issued_at AT TIME ZONE 'Asia/Kathmandu')::date; END IF;
 ELSE
   IF TG_OP<>'INSERT' THEN old_date:=CASE WHEN TG_TABLE_NAME='purchases' THEN (prev->>'purchase_date')::date WHEN TG_TABLE_NAME='karigar_payments' THEN (prev->>'payment_date')::date WHEN TG_TABLE_NAME='payments' THEN ((prev->>'paid_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date ELSE ((prev->>'purchased_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date END; END IF;
   IF TG_OP<>'DELETE' THEN new_date:=CASE WHEN TG_TABLE_NAME='purchases' THEN (doc->>'purchase_date')::date WHEN TG_TABLE_NAME='karigar_payments' THEN (doc->>'payment_date')::date WHEN TG_TABLE_NAME='payments' THEN ((doc->>'paid_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date ELSE ((doc->>'purchased_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date END; END IF;
 END IF;
 IF EXISTS(SELECT 1 FROM fiscal_years WHERE closed_at IS NOT NULL AND (old_date BETWEEN starts_on AND ends_on OR new_date BETWEEN starts_on AND ends_on)) THEN
  -- Removing a staff account only clears its link on archived records.
  IF TG_OP='UPDATE' AND (prev - link_keys)=(doc - link_keys)
     AND NOT EXISTS(SELECT 1 FROM unnest(link_keys) k WHERE k<>'updated_at' AND doc ? k AND doc->k <> 'null'::jsonb AND doc->k IS DISTINCT FROM prev->k) THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='invoices' AND TG_OP='UPDATE' AND (prev-'amount_paid'-'balance_due'-'status'-'updated_at')=(doc-'amount_paid'-'balance_due'-'status'-'updated_at') AND NEW.status IN ('issued','partial','paid') THEN RETURN NEW; END IF;
  IF TG_TABLE_NAME='payments' AND TG_OP='UPDATE' AND (prev-'invoice_id'-'updated_at')=(doc-'invoice_id'-'updated_at') THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'This fiscal year is closed. Record the correction in the current year instead.';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_closed_fiscal_other_books()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date; od date; v jsonb; ov jsonb;
  link_keys text[] := ARRAY['created_by','processed_by','voided_by','changed_by','updated_at'];
BEGIN
 PERFORM rollover_fiscal_books();
 IF TG_OP<>'DELETE' THEN v:=to_jsonb(NEW); END IF;
 IF TG_OP<>'INSERT' THEN ov:=to_jsonb(OLD); END IF;
 IF TG_TABLE_NAME='sales_returns' THEN
  d:=((v->>'processed_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date; od:=((ov->>'processed_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date;
 ELSIF TG_TABLE_NAME='sales_return_items' THEN
  SELECT (processed_at AT TIME ZONE 'Asia/Kathmandu')::date INTO d FROM sales_returns WHERE id=(v->>'return_id')::uuid;
  SELECT (processed_at AT TIME ZONE 'Asia/Kathmandu')::date INTO od FROM sales_returns WHERE id=(ov->>'return_id')::uuid;
 ELSE
  d:=((v->>'accrued_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date; od:=((ov->>'accrued_at')::timestamptz AT TIME ZONE 'Asia/Kathmandu')::date;
 END IF;
 IF EXISTS(SELECT 1 FROM fiscal_years WHERE closed_at IS NOT NULL AND (d BETWEEN starts_on AND ends_on OR od BETWEEN starts_on AND ends_on)) THEN
  -- Removing a staff account only clears its link on archived records.
  IF TG_OP='UPDATE' AND (ov - link_keys)=(v - link_keys)
     AND NOT EXISTS(SELECT 1 FROM unnest(link_keys) k WHERE k<>'updated_at' AND v ? k AND v->k <> 'null'::jsonb AND v->k IS DISTINCT FROM ov->k) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Fiscal year is closed; record changes in the current year';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_closed_fiscal_payments()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE d date; od date; BEGIN
 PERFORM rollover_fiscal_books();
 IF TG_OP<>'DELETE' THEN d:=(NEW.paid_at AT TIME ZONE 'Asia/Kathmandu')::date; END IF;
 IF TG_OP<>'INSERT' THEN od:=(OLD.paid_at AT TIME ZONE 'Asia/Kathmandu')::date; END IF;
 IF EXISTS(SELECT 1 FROM fiscal_years WHERE closed_at IS NOT NULL AND (d BETWEEN starts_on AND ends_on OR od BETWEEN starts_on AND ends_on)) THEN
  -- Removing a staff account only clears its link on archived receipts.
  IF TG_OP='UPDATE' AND OLD.created_by IS NOT NULL AND NEW.created_by IS NULL AND
   (to_jsonb(OLD)-'created_by'-'updated_at')=(to_jsonb(NEW)-'created_by'-'updated_at') THEN RETURN NEW; END IF;
  -- Allocation of a carried advance does not alter the already archived receipt.
  IF TG_OP='UPDATE' AND OLD.invoice_id IS NULL AND OLD.amount>0 AND NEW.amount>0 AND NEW.amount<=OLD.amount AND
   (to_jsonb(OLD)-'amount'-'invoice_id'-'notes'-'updated_at')=(to_jsonb(NEW)-'amount'-'invoice_id'-'notes'-'updated_at') THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' AND NEW.invoice_id IS NOT NULL AND (NEW.reference='CUST_ADVANCE' OR NEW.order_id IS NOT NULL) AND
    EXISTS(SELECT 1 FROM invoices i JOIN fiscal_years f ON (i.issued_at AT TIME ZONE 'Asia/Kathmandu')::date BETWEEN f.starts_on AND f.ends_on WHERE i.id=NEW.invoice_id AND f.closed_at IS NULL) AND
    EXISTS(SELECT 1 FROM payments p WHERE p.invoice_id IS NULL AND p.customer_id=NEW.customer_id AND p.paid_at=NEW.paid_at AND p.method=NEW.method AND p.amount>0) THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Receipt date belongs to a closed fiscal year';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.guard_imported_invoice()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.is_imported AND coalesce(current_setting('app.import_write', true), '') <> 'on' THEN
    -- Removing a staff account only clears its link on the locked bill.
    IF OLD.created_by IS NOT NULL AND NEW.created_by IS NULL
       AND (to_jsonb(OLD)-'created_by'-'updated_at')=(to_jsonb(NEW)-'created_by'-'updated_at') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'Imported past bills are locked and cannot be changed';
  END IF;
  RETURN NEW;
END $function$;

ALTER TABLE public.invoices VALIDATE CONSTRAINT invoices_amounts_scale;

-- Stock items keep the id of whoever added them without depending on the account still existing,
-- so removing a staff member never rewrites stock rows.
ALTER TABLE public.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_created_by_fkey;