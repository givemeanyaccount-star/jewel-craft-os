CREATE TABLE public.fenegosida_rates (
  rate_date date PRIMARY KEY,
  gold_per_tola numeric(14,2),
  gold_per_10g numeric(14,2),
  silver_per_tola numeric(14,2),
  silver_per_10g numeric(14,2),
  fetched_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.fenegosida_rates IS 'Daily rates as published by FENEGOSIDA; reference history for charts, never used for billing.';
GRANT SELECT ON public.fenegosida_rates TO authenticated;
GRANT ALL ON public.fenegosida_rates TO service_role;
ALTER TABLE public.fenegosida_rates ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Dashboard users can read FENEGOSIDA rates"
  ON public.fenegosida_rates FOR SELECT TO authenticated
  USING (public.user_has_permission(auth.uid(), 'view_dashboard'));