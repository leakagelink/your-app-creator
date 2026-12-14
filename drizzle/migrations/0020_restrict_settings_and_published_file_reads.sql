DROP POLICY "settings readable" ON public.app_settings;
REVOKE SELECT ON public.app_settings FROM anon;
GRANT SELECT (id, commission_percent) ON public.app_settings TO anon;
CREATE POLICY "public commission singleton" ON public.app_settings FOR SELECT TO anon USING (id = 1);
CREATE POLICY "signed in payment settings" ON public.app_settings FOR SELECT TO authenticated USING (id = 1 AND (SELECT auth.uid()) IS NOT NULL);

DROP POLICY "anyone reads apk" ON storage.objects;
CREATE POLICY "download current published apk" ON storage.objects FOR SELECT TO anon, authenticated USING (
 bucket_id = 'app-apk' AND name = (SELECT apk_path FROM public.app_release WHERE id = 1)
);

DROP POLICY "read saved merchant qr" ON storage.objects;
CREATE POLICY "signed in saved or own admin merchant qr" ON storage.objects FOR SELECT TO authenticated USING (
 bucket_id = 'merchant-qr' AND (SELECT auth.uid()) IS NOT NULL AND (
 name = (SELECT merchant_qr_path FROM public.app_settings WHERE id = 1)
 OR ((SELECT public.has_role((SELECT auth.uid()), 'admin')) AND (storage.foldername(name))[1] = (SELECT auth.uid())::text)
 )
);