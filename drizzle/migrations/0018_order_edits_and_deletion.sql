
CREATE OR REPLACE FUNCTION public.edit_order_payment(
  _payment_id uuid, _amount numeric, _method text, _paid_on date, _reference text, _reason text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE p record; o record; new_paid timestamptz; new_ref text; new_method text; old_day date;
BEGIN
  IF auth.uid() IS NULL OR NOT (private.has_role(auth.uid(),'admin'::app_role) OR private.has_role(auth.uid(),'manager'::app_role)) THEN
    RAISE EXCEPTION 'Only a manager or admin can change a recorded advance';
  END IF;
  IF _reason IS NULL OR length(trim(_reason)) < 3 THEN RAISE EXCEPTION 'A reason is required'; END IF;
  SELECT * INTO p FROM public.payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND OR p.order_id IS NULL THEN RAISE EXCEPTION 'This is not an order advance'; END IF;
  IF p.invoice_id IS NOT NULL THEN RAISE EXCEPTION 'This advance is already used on a bill and cannot be changed'; END IF;
  IF p.amount <= 0 THEN RAISE EXCEPTION 'Refund entries cannot be changed'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = p.order_id FOR UPDATE;
  IF o.status = 'cancelled' THEN RAISE EXCEPTION 'This order is cancelled'; END IF;
  IF _amount IS NULL OR round(_amount, 2) <= 0 THEN RAISE EXCEPTION 'Enter an amount above zero (use Remove to delete the advance)'; END IF;
  old_day := (p.paid_at AT TIME ZONE 'Asia/Kathmandu')::date;
  IF _paid_on IS NULL THEN _paid_on := old_day; END IF;
  IF _paid_on > (now() AT TIME ZONE 'Asia/Kathmandu')::date THEN RAISE EXCEPTION 'The paid date cannot be in the future'; END IF;
  IF p.method = 'old_gold' THEN
    IF p.reference IS DISTINCT FROM 'OG-PENDING' THEN
      RAISE EXCEPTION 'This old metal value comes from receipt %. It cannot be changed here', coalesce(p.reference, '');
    END IF;
    new_method := 'old_gold'; new_ref := p.reference;
  ELSE
    IF _method IS NULL OR _method NOT IN ('cash','cheque','bank_transfer','esewa','khalti','fonepay','other') THEN
      RAISE EXCEPTION 'Choose a valid payment method';
    END IF;
    new_method := _method; new_ref := nullif(trim(coalesce(_reference, '')), '');
    IF new_ref IS NOT NULL AND length(new_ref) > 120 THEN RAISE EXCEPTION 'Reference is too long'; END IF;
  END IF;
  new_paid := CASE WHEN _paid_on = old_day THEN p.paid_at ELSE (_paid_on::text || ' 12:00:00+05:45')::timestamptz END;
  IF round(_amount,2) = p.amount AND new_method = p.method::text AND new_paid = p.paid_at AND new_ref IS NOT DISTINCT FROM p.reference THEN
    RAISE EXCEPTION 'Nothing was changed';
  END IF;
  UPDATE public.payments SET amount = round(_amount,2), method = new_method::payment_method, paid_at = new_paid, reference = new_ref
   WHERE id = p.id;
  UPDATE public.orders SET advance_paid = coalesce((SELECT round(sum(amount),2) FROM public.payments WHERE order_id = o.id), 0) WHERE id = o.id;
  INSERT INTO public.audit_logs (actor_id, actor_email, action, details)
  VALUES (auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()), 'order_advance_edited', jsonb_build_object(
    'order_id', o.id, 'order_no', o.order_no, 'payment_id', p.id, 'reason', trim(_reason),
    'old', jsonb_build_object('amount', p.amount, 'method', p.method, 'paid_on', old_day, 'reference', p.reference),
    'new', jsonb_build_object('amount', round(_amount,2), 'method', new_method, 'paid_on', _paid_on, 'reference', new_ref)));
END $function$;

CREATE OR REPLACE FUNCTION public.remove_order_payment(_payment_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE p record; o record;
BEGIN
  IF auth.uid() IS NULL OR NOT (private.has_role(auth.uid(),'admin'::app_role) OR private.has_role(auth.uid(),'manager'::app_role)) THEN
    RAISE EXCEPTION 'Only a manager or admin can remove a recorded advance';
  END IF;
  IF _reason IS NULL OR length(trim(_reason)) < 3 THEN RAISE EXCEPTION 'A reason is required'; END IF;
  SELECT * INTO p FROM public.payments WHERE id = _payment_id FOR UPDATE;
  IF NOT FOUND OR p.order_id IS NULL THEN RAISE EXCEPTION 'This is not an order advance'; END IF;
  IF p.invoice_id IS NOT NULL THEN RAISE EXCEPTION 'This advance is already used on a bill and cannot be removed'; END IF;
  IF p.amount <= 0 THEN RAISE EXCEPTION 'Refund entries cannot be removed'; END IF;
  IF p.method = 'old_gold' AND p.reference IS DISTINCT FROM 'OG-PENDING' THEN
    RAISE EXCEPTION 'This old metal advance has receipt %. It cannot be removed here', coalesce(p.reference, '');
  END IF;
  SELECT * INTO o FROM public.orders WHERE id = p.order_id FOR UPDATE;
  IF o.status = 'cancelled' THEN RAISE EXCEPTION 'This order is cancelled'; END IF;
  DELETE FROM public.payments WHERE id = p.id;
  UPDATE public.orders SET advance_paid = coalesce((SELECT round(sum(amount),2) FROM public.payments WHERE order_id = o.id), 0) WHERE id = o.id;
  INSERT INTO public.audit_logs (actor_id, actor_email, action, details)
  VALUES (auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()), 'order_advance_removed', jsonb_build_object(
    'order_id', o.id, 'order_no', o.order_no, 'payment_id', p.id, 'reason', trim(_reason),
    'old', jsonb_build_object('amount', p.amount, 'method', p.method, 'paid_on', (p.paid_at AT TIME ZONE 'Asia/Kathmandu')::date, 'reference', p.reference)));
END $function$;

CREATE OR REPLACE FUNCTION public.log_order_change(_order_id uuid, _order_item_id uuid, _changes jsonb, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE o record; item_name text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.user_has_permission(auth.uid(), 'order_manage') THEN RAISE EXCEPTION 'not authorized'; END IF;
  SELECT id, order_no INTO o FROM public.orders WHERE id = _order_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'order not found'; END IF;
  IF _changes IS NULL OR jsonb_typeof(_changes) <> 'array' OR jsonb_array_length(_changes) = 0 OR length(_changes::text) > 6000 THEN
    RAISE EXCEPTION 'invalid change list';
  END IF;
  IF _order_item_id IS NOT NULL THEN
    SELECT description INTO item_name FROM public.order_items WHERE id = _order_item_id AND order_id = _order_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'order item not found'; END IF;
  END IF;
  INSERT INTO public.audit_logs (actor_id, actor_email, action, details)
  VALUES (auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()),
    CASE WHEN _order_item_id IS NULL THEN 'order_edited' ELSE 'order_item_edited' END,
    jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'order_item_id', _order_item_id, 'item', item_name,
      'changes', _changes, 'reason', nullif(left(trim(coalesce(_reason,'')), 300), '')));
END $function$;

CREATE OR REPLACE FUNCTION public.order_change_log(_order_id uuid)
RETURNS TABLE (id uuid, action text, actor_email text, details jsonb, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT a.id, a.action, a.actor_email, a.details, a.created_at
  FROM public.audit_logs a
  WHERE public.user_has_permission(auth.uid(), 'order_view')
    AND a.action IN ('order_edited','order_item_edited','order_advance_edited','order_advance_removed')
    AND a.details->>'order_id' = _order_id::text
  ORDER BY a.created_at DESC LIMIT 200
$function$;

CREATE OR REPLACE FUNCTION public.delete_order_record(_order_id uuid, _reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE o record; snap jsonb; cust text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(auth.uid(),'admin'::app_role) THEN
    RAISE EXCEPTION 'Only an administrator can delete an order';
  END IF;
  IF _reason IS NULL OR length(trim(_reason)) < 3 THEN RAISE EXCEPTION 'A reason is required'; END IF;
  SELECT * INTO o FROM public.orders WHERE id = _order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF o.status <> 'completed' THEN
    RAISE EXCEPTION 'Only completed orders can be deleted. Cancel an unfinished order instead.';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.order_item_receipts r
    JOIN public.order_items i ON i.id = r.order_item_id
    JOIN public.inventory_items s ON s.id = r.inventory_item_id
    WHERE i.order_id = _order_id AND s.status = 'reserved' AND r.status NOT IN ('billed','cancelled')
  ) THEN RAISE EXCEPTION 'A finished piece is still held in stock for this order. Bill or release it first.'; END IF;

  SELECT full_name INTO cust FROM public.customers WHERE id = o.customer_id;
  snap := jsonb_build_object(
    'order_id', o.id, 'order_no', o.order_no, 'customer', cust, 'order_date', o.order_date,
    'estimated_total', o.estimated_total, 'advance_paid', o.advance_paid, 'reason', trim(_reason),
    'items', (SELECT coalesce(jsonb_agg(jsonb_build_object('item', left(description, 80), 'metal', metal, 'purity', purity,
        'qty', quantity, 'net_weight', expected_net_weight, 'estimate', estimated_amount)), '[]'::jsonb)
      FROM (SELECT * FROM public.order_items WHERE order_id = _order_id ORDER BY created_at LIMIT 25) x),
    'bills', (SELECT coalesce(jsonb_agg(invoice_number), '[]'::jsonb) FROM public.invoices WHERE order_id = _order_id),
    'advance_not_on_a_bill', (SELECT coalesce(round(sum(amount),2), 0) FROM public.payments
      WHERE order_id = _order_id AND invoice_id IS NULL AND method <> 'old_gold'));

  BEGIN
    -- Advances already used on a bill stay recognisable as advances once the order link is gone.
    UPDATE public.payments SET
      reference = CASE WHEN invoice_id IS NOT NULL AND method <> 'old_gold' AND amount > 0 THEN 'ADVANCE' ELSE reference END,
      notes = left(coalesce(notes || ' · ', '') || 'order ' || o.order_no || ' (deleted)'
        || CASE WHEN invoice_id IS NOT NULL AND method <> 'old_gold' AND amount > 0 AND reference IS NOT NULL AND reference <> 'ADVANCE'
             THEN ' · ref ' || reference ELSE '' END, 500)
    WHERE order_id = _order_id;
    DELETE FROM public.orders WHERE id = _order_id;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'This order cannot be deleted because its bills or receipts are locked (%).', SQLERRM;
  END;

  INSERT INTO public.audit_logs (actor_id, actor_email, action, details)
  VALUES (auth.uid(), (SELECT email FROM auth.users WHERE id = auth.uid()), 'order_deleted', snap);
  RETURN snap;
END $function$;

REVOKE EXECUTE ON FUNCTION public.edit_order_payment(uuid, numeric, text, date, text, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.remove_order_payment(uuid, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.log_order_change(uuid, uuid, jsonb, text) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.order_change_log(uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.delete_order_record(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.edit_order_payment(uuid, numeric, text, date, text, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.remove_order_payment(uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.log_order_change(uuid, uuid, jsonb, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.order_change_log(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.delete_order_record(uuid, text) TO authenticated, service_role;
