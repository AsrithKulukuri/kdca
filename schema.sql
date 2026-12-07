create table if not exists profiles (
  id uuid references auth.users on delete cascade primary key,
  full_name text not null,
  phone text unique not null,
  email text,
  dob date not null,
  age_group text not null,
  role text not null,
  experience text not null,
  cricheros_link text,
  aadhaar_last4 text not null,
  aadhaar_encrypted text not null,
  status text default 'pending',
  rejection_reason text,
  qr_code_url text,
  notification_sent boolean default false,
  reg_number text unique,
  password text,
  payment_status text default 'pending',
  payment_ref text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table profiles add column if not exists reg_number text;
alter table profiles add column if not exists password text;
alter table profiles add column if not exists payment_status text default 'pending';
alter table profiles add column if not exists payment_ref text;
alter table profiles add column if not exists updated_at timestamptz default now();

create table if not exists documents (
  id uuid default gen_random_uuid() primary key,
  profile_id uuid references profiles on delete cascade,
  doc_type text not null,
  storage_path text not null,
  uploaded_at timestamptz default now()
);

create table if not exists camp_registrations (
  id uuid default gen_random_uuid() primary key,
  full_name text not null,
  phone text not null,
  email text not null,
  dob date not null,
  profile_image_path text,
  razorpay_order_id text,
  razorpay_payment_id text,
  payment_status text default 'pending',
  status text default 'pending',
  rejection_reason text,
  qr_code_url text,
  attendance_marked boolean default false,
  notification_sent boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create table if not exists attendance_logs (
  id uuid default gen_random_uuid() primary key,
  camp_registration_id uuid references camp_registrations,
  scanned_by uuid,
  scanned_at timestamptz default now(),
  location_note text
);

create table if not exists admins (
  id uuid references auth.users on delete cascade primary key,
  full_name text not null,
  email text unique not null,
  role text default 'admin',
  last_login timestamptz,
  created_at timestamptz default now()
);

create table if not exists audit_logs (
  id uuid default gen_random_uuid() primary key,
  admin_id uuid,
  target_id uuid,
  target_type text,
  action text not null,
  notes text,
  ip_address text,
  created_at timestamptz default now()
);

create table if not exists notifications_log (
  id uuid default gen_random_uuid() primary key,
  recipient_id uuid,
  recipient_type text,
  channel text,
  message_body text,
  status text default 'sent',
  sent_at timestamptz default now()
);

create table if not exists system_settings (
  id integer primary key default 1,
  camp_fee integer default 2000,
  player_approved_whatsapp_template text,
  player_approved_email_template text,
  player_rejected_whatsapp_template text,
  player_rejected_email_template text,
  camp_approved_whatsapp_template text,
  camp_approved_email_template text,
  updated_at timestamptz default now()
);

insert into system_settings (id)
select 1
where not exists (
  select 1 from system_settings where id = 1
);

create table if not exists news_updates (
  id uuid default gen_random_uuid() primary key,
  tag text not null,
  title text not null,
  date text not null,
  link text,
  image_url text,
  is_published boolean default true,
  created_at timestamptz default now()
);

create table if not exists grounds (
  id uuid default gen_random_uuid() primary key,
  name text not null,
  slug text unique not null,
  description text,
  hourly_rate integer default 0,
  is_active boolean default true,
  open_time text default '09:00',
  close_time text default '17:30',
  created_at timestamptz default now()
);

insert into grounds (name, slug, description, hourly_rate, is_active, open_time, close_time)
select
  'Deccan Cricket Ground & Sports Park',
  'deccan-cricket-ground',
  'SR Garden Backside Road, YSR Colony Road, Khammam',
  3500,
  true,
  '09:00',
  '17:30'
where not exists (
  select 1 from grounds where slug = 'deccan-cricket-ground'
);

create table if not exists ground_bookings (
  id uuid default gen_random_uuid() primary key,
  ground_id uuid references grounds on delete cascade,
  player_id text not null,
  player_name text not null,
  player_phone text,
  booking_date date not null,
  start_hour numeric not null,
  end_hour numeric not null,
  total_hours numeric not null,
  total_price integer not null,
  paid_amount integer default 0,
  balance_due integer,
  payment_method text,
  razorpay_order_id text,
  razorpay_payment_id text,
  admin_otp_id text,
  status text default 'confirmed',
  payment_status text default 'pending',
  notes text,
  created_at timestamptz default now()
);

alter table ground_bookings add column if not exists paid_amount integer default 0;
alter table ground_bookings add column if not exists balance_due integer;
alter table ground_bookings add column if not exists payment_method text;
alter table ground_bookings add column if not exists razorpay_order_id text;
alter table ground_bookings add column if not exists razorpay_payment_id text;
alter table ground_bookings add column if not exists admin_otp_id text;

create table if not exists ground_checkouts (
  checkout_id text primary key,
  ground_id text not null,
  ground_name text not null,
  location text not null,
  booking_date date not null,
  slot_ids jsonb not null default '[]'::jsonb,
  slot_labels jsonb not null default '[]'::jsonb,
  total_hours numeric not null,
  total_price integer not null,
  min_payable integer not null default 1500,
  player_name text not null,
  player_email text not null,
  player_phone text default '',
  notes text default '',
  email_verified_at timestamptz default now(),
  created_at timestamptz default now()
);

create table if not exists ground_admin_otps (
  id text primary key,
  code text not null,
  booking_request_id text,
  player_name text,
  player_phone text,
  booking_date text,
  slot_summary text,
  paid_amount integer default 0,
  total_amount integer,
  notes text,
  status text not null default 'active',
  created_by text not null,
  created_at timestamptz default now(),
  expires_at timestamptz not null,
  used_at timestamptz,
  booking_id text
);

alter table ground_admin_otps add column if not exists paid_amount integer default 0;
alter table ground_admin_otps add column if not exists total_amount integer;

create index if not exists idx_ground_bookings_ground_date on ground_bookings (ground_id, booking_date);
create index if not exists idx_ground_checkouts_created_at on ground_checkouts (created_at);
create index if not exists idx_ground_admin_otps_code_status on ground_admin_otps (code, status);

-- RLS
alter table profiles enable row level security;
alter table documents enable row level security;
alter table camp_registrations enable row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and policyname = 'users read own profile'
  ) then
    create policy "users read own profile"
      on profiles for select using (auth.uid() = id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and policyname = 'users insert own profile'
  ) then
    create policy "users insert own profile"
      on profiles for insert with check (auth.uid() = id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'profiles' and policyname = 'users update own profile'
  ) then
    create policy "users update own profile"
      on profiles for update using (auth.uid() = id);
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'documents' and policyname = 'users read own documents'
  ) then
    create policy "users read own documents"
      on documents for select using (
        auth.uid() = (select id from profiles where id = profile_id)
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'documents' and policyname = 'users insert own documents'
  ) then
    create policy "users insert own documents"
      on documents for insert with check (
        auth.uid() = (select id from profiles where id = profile_id)
      );
  end if;
end $$;
