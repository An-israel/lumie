-- Storage for product images, the hero video and its poster.
-- Public read (served from Supabase's CDN); only admins can upload or change
-- files, and uploads go straight from the browser with signed URLs.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media', 'media', true, 15728640,
  array['image/webp', 'image/avif', 'image/jpeg', 'image/png', 'video/mp4', 'video/webm']
)
on conflict (id) do nothing;

create policy "Anyone reads media" on storage.objects
  for select using (bucket_id = 'media');

create policy "Admins upload media" on storage.objects
  for insert to authenticated with check (bucket_id = 'media' and public.is_staff());

create policy "Admins update media" on storage.objects
  for update to authenticated using (bucket_id = 'media' and public.is_staff());

create policy "Owner deletes media" on storage.objects
  for delete to authenticated using (bucket_id = 'media' and public.is_owner());
