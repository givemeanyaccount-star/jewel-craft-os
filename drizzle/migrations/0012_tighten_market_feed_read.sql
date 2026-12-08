DROP POLICY IF EXISTS "Signed-in staff can read market feed" ON public.market_feed;
CREATE POLICY "Dashboard viewers can read market feed" ON public.market_feed
  FOR SELECT TO authenticated
  USING (public.user_has_permission(auth.uid(), 'view_dashboard'));