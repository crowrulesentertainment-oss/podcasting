create policy cr_documentary_archive_worker_auth_service_read
on public.cr_documentary_archive_worker_auth
for select to service_role
using (true);
