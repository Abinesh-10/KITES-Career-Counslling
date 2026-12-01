-- Public bucket for downloadable PDFs. Uploads need a link signed by the server.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resources', 'resources', true, 15728640, array['application/pdf'])
on conflict (id) do nothing;
