DO $migration$
DECLARE _definition text; _anchor text := 'IF NOT FOUND THEN RAISE EXCEPTION ''item not found''; END IF;';
BEGIN
  SELECT pg_get_functiondef('public.request_inventory_weight_adjustment(uuid,numeric,numeric,numeric,text,text)'::regprocedure) INTO _definition;
  IF position(_anchor in _definition) = 0 THEN RAISE EXCEPTION 'Weight adjustment function has changed; review before updating'; END IF;
  _definition := replace(_definition, _anchor, _anchor || E'\n  -- Fine silver net weight is already on the shop fine basis.\n  IF _it.metal = ''silver'' AND trim(_it.purity) = ''999'' THEN _fine := _net; END IF;');
  EXECUTE _definition;
END;
$migration$;