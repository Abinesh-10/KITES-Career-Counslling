-- Private bucket for UPI payment screenshots. Not public: only the server (service role)
-- reads and writes it, and admins see a link that expires after a few minutes.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 4194304, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;
