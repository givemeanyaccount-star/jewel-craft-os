CREATE TABLE public.market_feed (
  kind text PRIMARY KEY,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  fetched_at timestamptz NOT NULL DEFAULT now(),
  last_error text
);
GRANT SELECT ON public.market_feed TO authenticated;
GRANT ALL ON public.market_feed TO service_role;
ALTER TABLE public.market_feed ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in staff can read market feed" ON public.market_feed
  FOR SELECT TO authenticated USING (true);