-- =====================================================================
-- HRGA OPS — SKEMA DATABASE SUPABASE (SINGLE-TENANT)
-- =====================================================================
-- Model arsitektur: SINGLE-TENANT (1 proyek Supabase per klien).
-- Memastikan isolasi data penuh antar klien untuk model sewa / retainer.
--
-- CARA PAKAI:
-- 1. Buat proyek Supabase baru (Region: ap-southeast-1 / Singapore).
-- 2. Buka SQL Editor -> New Query, tempel seluruh file ini, klik Run.
-- 3. Buka Authentication -> Users -> Add User untuk membuat akun Developer pertama.
-- 4. Jalankan blok sinkronisasi di bagian paling bawah (atau ganti email/UID-nya)
--    agar akun Developer punya role = 'developer' dan is_active = true.
-- 5. Bucket 'hrga-media' dibuat privat di bawah; jika akun tidak mengizinkan
--    insert ke storage.buckets via SQL, buat manual di Storage -> New Bucket
--    (nama: hrga-media, Public: OFF, Max file size: 5 MB,
--     Allowed MIME: image/jpeg, image/png, image/webp, application/pdf).
-- =====================================================================

-- =====================================================================
-- 1. PROFIL USER, TRIGGER AMAN & HELPER HAK AKSES
-- =====================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text unique not null,
  full_name text not null,
  role text not null default 'field' check (role in ('developer', 'admin', 'field')),
  department text not null default 'Operasional',
  is_active boolean not null default true,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists email text;

-- Aman dari penimpaan role: bila profil sudah ada (konflik id), DO NOTHING
-- dan role awal user baru selalu 'field' (terendah).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  base_username text;
begin
  base_username := coalesce(
    nullif(trim(lower(new.raw_user_meta_data->>'username')), ''),
    regexp_replace(split_part(coalesce(new.email, new.id::text), '@', 1), '[^a-z0-9._-]', '_', 'g')
  );

  insert into public.profiles (id, email, username, full_name, role, department, is_active)
  values (
    new.id,
    new.email,
    base_username,
    coalesce(nullif(trim(new.raw_user_meta_data->>'full_name'), ''), base_username),
    'field',
    coalesce(nullif(trim(new.raw_user_meta_data->>'department'), ''), 'Operasional'),
    true
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Cegah eskalasi role / pengaktifan ulang sendiri oleh non-developer
-- (eksekusi dari SQL Editor / service_role memiliki auth.uid() IS NULL sehingga tetap diizinkan).
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  actor_role text;
begin
  if auth.uid() is null then
    new.updated_at := now();
    return new;
  end if;

  select role into actor_role
  from public.profiles
  where id = auth.uid() and is_active = true
  limit 1;

  if actor_role is distinct from 'developer' then
    if new.role is distinct from old.role then
      raise exception 'Hanya DEVELOPER yang dapat mengubah role akun.';
    end if;
    if new.id = auth.uid() and new.is_active is distinct from old.is_active then
      raise exception 'Anda tidak dapat mengubah status aktif akun Anda sendiri.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_prevent_profile_escalation on public.profiles;
create trigger trg_prevent_profile_escalation
  before update on public.profiles
  for each row execute procedure public.prevent_profile_privilege_escalation();

-- Helper cek role user yang sedang login (aman dari rekursi RLS)
create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles
  where id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active = true
  );
$$;

create or replace function public.is_admin_or_dev()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() in ('admin', 'developer'), false);
$$;

create or replace function public.is_developer()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'developer', false);
$$;

-- =====================================================================
-- 2. PENGATURAN APLIKASI (TANPA TOKEN / SECRET)
-- =====================================================================
create table if not exists public.app_settings (
  id text primary key default 'default' check (id = 'default'),
  organization_name text not null default 'Operasional HRGA',
  reminder_days_stnk integer not null default 30 check (reminder_days_stnk >= 1),
  reminder_days_spare_key integer not null default 30 check (reminder_days_spare_key >= 1),
  updated_at timestamptz not null default now(),
  updated_by text
);

insert into public.app_settings (id, organization_name)
values ('default', 'Operasional HRGA')
on conflict (id) do nothing;

-- =====================================================================
-- 3. MODUL ARMADA, PAJAK, SERVIS, PEMINJAMAN, KUNCI & PENEMPATAN
-- =====================================================================
create table if not exists public.vehicles (
  id text primary key,
  unit_code text unique not null,
  plate_number text not null,
  old_plate_number text,
  brand_model text not null,
  type text not null,
  body_type text,
  year integer not null,
  color text,
  chassis_number text,
  engine_number text,
  owner_entity text,
  asset_holder text,
  bpkb_number text,
  bpkb_location text,
  karoseri_notes text,
  stnk_due_date date not null,
  plate_5year_due_date date not null,
  last_odometer_km integer not null default 0,
  availability_status text not null default 'Tersedia di Garasi'
    check (availability_status in ('Tersedia di Garasi', 'Sedang Dipinjam', 'Servis/Bengkel', 'Nonaktif')),
  spare_key_status text not null default 'Tersedia di Lemari HRGA',
  spare_key_state text not null default 'Ada'
    check (spare_key_state in ('Ada', 'Tidak Ada', 'Hilang')),
  spare_key_location text not null default 'Brankas HRGA',
  spare_key_last_checked date,
  spare_key_checked_by text,
  assigned_unit text not null default 'Belum Ditempatkan',
  placement_start_date date,
  placement_status text default 'Aktif'
    check (placement_status in ('Aktif', 'Mutasi', 'Cadangan', 'Karoseri')),
  location_needs_verification boolean not null default false,
  raw_imported_location text,
  notes text,
  deactivated_at timestamptz,
  deactivated_by text,
  deactivation_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.vehicle_tax_records (
  id text primary key,
  vehicle_id text not null references public.vehicles(id) on delete restrict,
  unit_code text not null,
  plate_number text not null,
  old_plate_number text,
  stnk_5year_expiry date not null,
  annual_tax_due_date date not null,
  tax_budget_amount bigint not null default 0,
  request_month text not null,
  budget_year integer not null,
  kitchen_location text not null default '-',
  notes text,
  created_by text,
  updated_at timestamptz not null default now()
);

create table if not exists public.fleet_logs (
  id text primary key,
  vehicle_id text not null references public.vehicles(id) on delete restrict,
  unit_code text,
  plate_number text,
  date date not null,
  record_type text not null
    check (record_type in ('Inspeksi Rutin', 'Servis Berkala', 'Perbaikan', 'Ganti Suku Cadang', 'Pajak / STNK')),
  workshop text not null,
  odometer_km integer not null default 0,
  work_description text,
  qty integer default 1,
  part_brand_type text,
  document_status text default 'PP Rencana'
    check (document_status in ('PP Rencana', 'Selesai (PP & History)')),
  cost bigint not null default 0,
  status text not null default 'Baru'
    check (status in ('Baru', 'Proses', 'Menunggu Verifikasi', 'Selesai / Disetujui')),
  notes text not null default '',
  photo_path text,
  photo_name text,
  checklist jsonb,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text,
  approved_by text,
  approved_at timestamptz
);

create table if not exists public.vehicle_loans (
  id text primary key,
  loan_code text unique not null,
  vehicle_id text not null references public.vehicles(id) on delete restrict,
  borrower_name text not null,
  department text not null,
  purpose text not null,
  out_date_time text not null,
  start_km integer not null default 0,
  out_condition_notes text,
  out_photo_path text,
  out_photo_name text,
  return_date_time text,
  end_km integer,
  distance_km integer,
  return_condition text
    check (return_condition is null or return_condition in ('Baik', 'Ada Kendala Ringan', 'Rusak / Perlu Servis')),
  return_notes text,
  return_photo_path text,
  return_photo_name text,
  status text not null default 'Aktif' check (status in ('Aktif', 'Selesai')),
  created_by text not null,
  returned_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.spare_key_logs (
  id text primary key,
  date date not null,
  vehicle_id text not null references public.vehicles(id) on delete restrict,
  status text not null check (status in ('Ada', 'Tidak Ada', 'Hilang')),
  storage_location text not null,
  checked_by text not null,
  notes text not null default '',
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.placement_locations (
  id text primary key,
  name text unique not null,
  "group" text not null check ("group" in ('Dapur / Cabang', 'Pool / Karoseri', 'Kantor / Cadangan')),
  aliases text[] not null default '{}',
  address text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.placement_mutations (
  id text primary key,
  mutation_code text unique not null,
  vehicle_id text not null references public.vehicles(id) on delete restrict,
  unit_code text not null,
  plate_number text not null,
  from_location text not null,
  to_location text not null,
  effective_date date not null,
  reason text not null,
  target_status text not null
    check (target_status in ('Aktif', 'Mutasi', 'Cadangan', 'Karoseri')),
  pic_name text not null,
  notes text,
  status text not null default 'Menunggu Verifikasi'
    check (status in ('Menunggu Verifikasi', 'Disetujui', 'Ditolak')),
  requested_by text not null,
  created_at timestamptz not null default now(),
  approved_by text,
  approved_at timestamptz,
  rejection_reason text
);

-- =====================================================================
-- 4. MODUL BANGUNAN & FASILITAS
-- =====================================================================
create table if not exists public.building_locations (
  id text primary key,
  name text not null,
  address text not null default '',
  areas text[] not null default '{}'
);

create table if not exists public.asset_categories (
  id text primary key,
  name text not null,
  description text not null default ''
);

create table if not exists public.building_tickets (
  id text primary key,
  ticket_code text unique not null,
  date date not null,
  location_id text not null references public.building_locations(id) on delete restrict,
  area text not null,
  category_id text not null references public.asset_categories(id) on delete restrict,
  title text not null,
  description text not null default '',
  priority text not null check (priority in ('Rendah', 'Sedang', 'Tinggi')),
  status text not null default 'Baru'
    check (status in ('Baru', 'Proses', 'Menunggu Verifikasi', 'Selesai / Disetujui')),
  vendor_name text,
  cost bigint not null default 0,
  before_photo_path text,
  before_photo_name text,
  after_photo_path text,
  after_photo_name text,
  reported_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by text,
  approved_by text,
  approved_at timestamptz,
  resolution_notes text
);

-- =====================================================================
-- 5. AUDIT LOG
-- =====================================================================
create table if not exists public.import_audit_logs (
  id text primary key,
  timestamp timestamptz not null default now(),
  dataset_type text not null,
  dataset_label text not null,
  file_name text not null,
  inserted integer not null default 0,
  updated integer not null default 0,
  skipped integer not null default 0,
  errors integer not null default 0,
  unmapped_columns text[] not null default '{}',
  imported_by text not null
);

create table if not exists public.vehicle_audit_logs (
  id text primary key,
  vehicle_id text not null,
  plate_number text not null,
  brand_model text not null,
  action text not null check (action in ('Nonaktifkan', 'Aktifkan Kembali', 'Hapus Permanen')),
  reason text not null,
  performed_by text not null,
  timestamp timestamptz not null default now()
);

create table if not exists public.system_audit_logs (
  id text primary key,
  action text not null,
  details text not null,
  status text not null check (status in ('success', 'error')),
  performed_by text not null,
  performed_role text not null default 'DEVELOPER',
  timestamp timestamptz not null default now()
);

-- =====================================================================
-- 6. INDEX UNTUK PERFORMA PENCARIAN & LAPORAN
-- =====================================================================
create index if not exists idx_tax_vehicle on public.vehicle_tax_records(vehicle_id);
create index if not exists idx_fleet_logs_vehicle on public.fleet_logs(vehicle_id, date desc);
create index if not exists idx_loans_vehicle on public.vehicle_loans(vehicle_id, status);
create index if not exists idx_key_logs_vehicle on public.spare_key_logs(vehicle_id, date desc);
create index if not exists idx_mutations_vehicle on public.placement_mutations(vehicle_id, status);
create index if not exists idx_tickets_loc on public.building_tickets(location_id, status);

-- =====================================================================
-- 7. ATURAN KEAMANAN KETAT (ROW LEVEL SECURITY / RLS)
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.app_settings enable row level security;
alter table public.vehicles enable row level security;
alter table public.vehicle_tax_records enable row level security;
alter table public.fleet_logs enable row level security;
alter table public.vehicle_loans enable row level security;
alter table public.spare_key_logs enable row level security;
alter table public.placement_locations enable row level security;
alter table public.placement_mutations enable row level security;
alter table public.building_locations enable row level security;
alter table public.asset_categories enable row level security;
alter table public.building_tickets enable row level security;
alter table public.import_audit_logs enable row level security;
alter table public.vehicle_audit_logs enable row level security;
alter table public.system_audit_logs enable row level security;

-- Profiles: user baca diri sendiri; admin baca/ubah field saja; developer kelola semua
drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select
  using (
    id = auth.uid()
    or public.is_developer()
    or (public.current_user_role() = 'admin' and role = 'field')
  );

drop policy if exists "profiles_dev_write" on public.profiles;
create policy "profiles_dev_write" on public.profiles for all
  using (public.is_developer())
  with check (public.is_developer());

drop policy if exists "profiles_admin_update_field" on public.profiles;
create policy "profiles_admin_update_field" on public.profiles for update
  using (public.current_user_role() = 'admin' and role = 'field')
  with check (public.current_user_role() = 'admin' and role = 'field');

drop policy if exists "profiles_self_update_login" on public.profiles;
create policy "profiles_self_update_login" on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- App settings: semua user aktif baca; admin/developer ubah
drop policy if exists "settings_read" on public.app_settings;
create policy "settings_read" on public.app_settings for select
  using (public.is_active_user());

drop policy if exists "settings_write" on public.app_settings;
create policy "settings_write" on public.app_settings for all
  using (public.is_admin_or_dev())
  with check (public.is_admin_or_dev());

-- Master data: semua user aktif baca; admin/developer kelola
drop policy if exists "vehicles_read" on public.vehicles;
create policy "vehicles_read" on public.vehicles for select using (public.is_active_user());
drop policy if exists "vehicles_write" on public.vehicles;
create policy "vehicles_write" on public.vehicles for all
  using (public.is_admin_or_dev()) with check (public.is_admin_or_dev());

drop policy if exists "tax_read" on public.vehicle_tax_records;
create policy "tax_read" on public.vehicle_tax_records for select using (public.is_active_user());
drop policy if exists "tax_write" on public.vehicle_tax_records;
create policy "tax_write" on public.vehicle_tax_records for all
  using (public.is_admin_or_dev()) with check (public.is_admin_or_dev());

drop policy if exists "ploc_read" on public.placement_locations;
create policy "ploc_read" on public.placement_locations for select using (public.is_active_user());
drop policy if exists "ploc_write" on public.placement_locations;
create policy "ploc_write" on public.placement_locations for all
  using (public.is_admin_or_dev()) with check (public.is_admin_or_dev());

drop policy if exists "bloc_read" on public.building_locations;
create policy "bloc_read" on public.building_locations for select using (public.is_active_user());
drop policy if exists "bloc_write" on public.building_locations;
create policy "bloc_write" on public.building_locations for all
  using (public.is_admin_or_dev()) with check (public.is_admin_or_dev());

drop policy if exists "cat_read" on public.asset_categories;
create policy "cat_read" on public.asset_categories for select using (public.is_active_user());
drop policy if exists "cat_write" on public.asset_categories;
create policy "cat_write" on public.asset_categories for all
  using (public.is_admin_or_dev()) with check (public.is_admin_or_dev());

-- fleet_logs: staf hanya bisa tambah/ubah/hapus selama belum 'Selesai / Disetujui'
drop policy if exists "flogs_read" on public.fleet_logs;
create policy "flogs_read" on public.fleet_logs for select
  using (public.is_active_user());

drop policy if exists "flogs_insert" on public.fleet_logs;
create policy "flogs_insert" on public.fleet_logs for insert
  with check (
    public.is_active_user()
    and (public.is_admin_or_dev() or status in ('Baru', 'Proses', 'Menunggu Verifikasi'))
  );

drop policy if exists "flogs_update" on public.fleet_logs;
create policy "flogs_update" on public.fleet_logs for update
  using (
    public.is_admin_or_dev()
    or (public.is_active_user() and status <> 'Selesai / Disetujui')
  )
  with check (
    public.is_admin_or_dev()
    or (
      public.is_active_user()
      and status in ('Baru', 'Proses', 'Menunggu Verifikasi')
      and coalesce(trim(updated_by), '') <> ''
    )
  );

drop policy if exists "flogs_delete" on public.fleet_logs;
create policy "flogs_delete" on public.fleet_logs for delete
  using (
    public.is_admin_or_dev()
    or (public.is_active_user() and status <> 'Selesai / Disetujui')
  );

-- building_tickets: selaras dengan TicketStatus frontend ('Baru' | 'Proses' | 'Menunggu Verifikasi' | 'Selesai / Disetujui')
drop policy if exists "tickets_read" on public.building_tickets;
create policy "tickets_read" on public.building_tickets for select
  using (public.is_active_user());

drop policy if exists "tickets_insert" on public.building_tickets;
create policy "tickets_insert" on public.building_tickets for insert
  with check (
    public.is_active_user()
    and (public.is_admin_or_dev() or status in ('Baru', 'Proses', 'Menunggu Verifikasi'))
  );

drop policy if exists "tickets_update" on public.building_tickets;
create policy "tickets_update" on public.building_tickets for update
  using (
    public.is_admin_or_dev()
    or (public.is_active_user() and status <> 'Selesai / Disetujui')
  )
  with check (
    public.is_admin_or_dev()
    or (
      public.is_active_user()
      and status in ('Baru', 'Proses', 'Menunggu Verifikasi')
      and coalesce(trim(updated_by), '') <> ''
    )
  );

drop policy if exists "tickets_delete" on public.building_tickets;
create policy "tickets_delete" on public.building_tickets for delete
  using (
    public.is_admin_or_dev()
    or (public.is_active_user() and status <> 'Selesai / Disetujui')
  );

-- vehicle_loans: staf hanya boleh update peminjaman yang masih 'Aktif' untuk mencatat pengembalian
drop policy if exists "loans_read" on public.vehicle_loans;
create policy "loans_read" on public.vehicle_loans for select
  using (public.is_active_user());

drop policy if exists "loans_insert" on public.vehicle_loans;
create policy "loans_insert" on public.vehicle_loans for insert
  with check (
    public.is_active_user()
    and status = 'Aktif'
    and coalesce(trim(created_by), '') <> ''
  );

drop policy if exists "loans_update" on public.vehicle_loans;
create policy "loans_update" on public.vehicle_loans for update
  using (
    public.is_admin_or_dev()
    or (public.is_active_user() and status = 'Aktif')
  )
  with check (
    public.is_admin_or_dev()
    or (
      public.is_active_user()
      and (
        (status = 'Selesai' and coalesce(trim(returned_by), '') <> '')
        or (status = 'Aktif' and coalesce(trim(updated_by), '') <> '')
      )
    )
  );

drop policy if exists "loans_delete" on public.vehicle_loans;
create policy "loans_delete" on public.vehicle_loans for delete
  using (public.is_admin_or_dev());

-- spare_key_logs: append-only bagi staf lapangan (tidak bisa ubah/hapus riwayat audit)
drop policy if exists "keys_read" on public.spare_key_logs;
create policy "keys_read" on public.spare_key_logs for select
  using (public.is_active_user());

drop policy if exists "keys_insert" on public.spare_key_logs;
create policy "keys_insert" on public.spare_key_logs for insert
  with check (
    public.is_active_user()
    and coalesce(trim(checked_by), '') <> ''
  );

drop policy if exists "keys_update" on public.spare_key_logs;
create policy "keys_update" on public.spare_key_logs for update
  using (public.is_admin_or_dev())
  with check (public.is_admin_or_dev() and coalesce(trim(updated_by), '') <> '');

drop policy if exists "keys_delete" on public.spare_key_logs;
create policy "keys_delete" on public.spare_key_logs for delete
  using (public.is_admin_or_dev());

-- placement_mutations: staf hanya boleh ajukan ('Menunggu Verifikasi'); approve/reject hanya admin/dev
drop policy if exists "mut_read" on public.placement_mutations;
create policy "mut_read" on public.placement_mutations for select
  using (public.is_active_user());

drop policy if exists "mut_insert" on public.placement_mutations;
create policy "mut_insert" on public.placement_mutations for insert
  with check (
    public.is_active_user()
    and (public.is_admin_or_dev() or status = 'Menunggu Verifikasi')
  );

drop policy if exists "mut_update_delete" on public.placement_mutations;
create policy "mut_update_delete" on public.placement_mutations for all
  using (public.is_admin_or_dev())
  with check (public.is_admin_or_dev());

-- Audit logs
drop policy if exists "imp_audit_read" on public.import_audit_logs;
create policy "imp_audit_read" on public.import_audit_logs for select using (public.is_admin_or_dev());
drop policy if exists "imp_audit_insert" on public.import_audit_logs;
create policy "imp_audit_insert" on public.import_audit_logs for insert with check (public.is_admin_or_dev());

drop policy if exists "veh_audit_read" on public.vehicle_audit_logs;
create policy "veh_audit_read" on public.vehicle_audit_logs for select using (public.is_admin_or_dev());
drop policy if exists "veh_audit_insert" on public.vehicle_audit_logs;
create policy "veh_audit_insert" on public.vehicle_audit_logs for insert with check (public.is_admin_or_dev());

drop policy if exists "sys_audit_dev" on public.system_audit_logs;
create policy "sys_audit_dev" on public.system_audit_logs for all
  using (public.is_developer()) with check (public.is_developer());

-- =====================================================================
-- 8. STORAGE PRIVAT UNTUK FOTO NOTA / KERUSAKAN (hrga-media)
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'hrga-media',
  'hrga-media',
  false,
  5242880, -- batas 5 MB per file
  array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
on conflict (id) do update
set public = false,
    file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

drop policy if exists "hrga_media_read" on storage.objects;
create policy "hrga_media_read" on storage.objects for select
  using (bucket_id = 'hrga-media' and public.is_active_user());

drop policy if exists "hrga_media_upload" on storage.objects;
create policy "hrga_media_upload" on storage.objects for insert
  with check (bucket_id = 'hrga-media' and public.is_active_user());

drop policy if exists "hrga_media_delete" on storage.objects;
create policy "hrga_media_delete" on storage.objects for delete
  using (bucket_id = 'hrga-media' and public.is_admin_or_dev());

-- =====================================================================
-- 9. AKTIFKAN SINKRONISASI REAL-TIME ANTAR PERANGKAT
-- =====================================================================
do $$
declare
  tbl text;
  tables text[] := array[
    'vehicles',
    'vehicle_tax_records',
    'fleet_logs',
    'vehicle_loans',
    'spare_key_logs',
    'placement_locations',
    'placement_mutations',
    'building_locations',
    'asset_categories',
    'building_tickets',
    'app_settings'
  ];
begin
  foreach tbl in array tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = tbl
    ) then
      execute format('alter publication supabase_realtime add table public.%I', tbl);
    end if;
  end loop;
end;
$$;

-- =====================================================================
-- 10. SINKRONISASI AKUN DEVELOPER AWAL (JALANKAN JIKA USER SUDAH ADA)
-- =====================================================================
insert into public.profiles (id, email, username, full_name, role, department, is_active)
select
  u.id,
  u.email,
  coalesce(nullif(split_part(u.email, '@', 1), ''), 'developer'),
  'Tim Developer',
  'developer',
  'Platform & Maintenance',
  true
from auth.users u
where u.email = 'idris.admkantor@gmail.com'
on conflict (id) do update
  set email = excluded.email,
      role = 'developer',
      is_active = true,
      updated_at = now();