-- Allow authenticated users through RLS on registration alert recipient settings.

grant select, insert, update, delete
  on table public.registration_notification_recipients
  to authenticated;
