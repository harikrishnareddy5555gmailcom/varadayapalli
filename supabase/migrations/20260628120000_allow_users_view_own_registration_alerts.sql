-- Allow authenticated users to view their own registration alert recipient settings.
drop policy if exists "Super admins can view registration alert recipients" on public.registration_notification_recipients;

create policy "Super admins can view registration alert recipients or users can view their own"
  on public.registration_notification_recipients
  for select
  to authenticated
  using (
    public.has_role(auth.uid(), 'super_admin'::public.app_role) 
    or auth.uid() = user_id
  );
