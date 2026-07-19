create table profiles (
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

create table documents (
  id uuid default gen_random_uuid() primary key,
  profile_id uuid references profiles on delete cascade,
  doc_type text not null,
  storage_path text not null,
  uploaded_at timestamptz default now()
);

create table camp_registrations (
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

create table attendance_logs (
  id uuid default gen_random_uuid() primary key,
  camp_registration_id uuid references camp_registrations,
  scanned_by uuid,
  scanned_at timestamptz default now(),
  location_note text
);

create table admins (
  id uuid references auth.users on delete cascade primary key,
  full_name text not null,
  email text unique not null,
  role text default 'admin',
  last_login timestamptz,
  created_at timestamptz default now()
);

create table audit_logs (
  id uuid default gen_random_uuid() primary key,
  admin_id uuid,
  target_id uuid,
  target_type text,
  action text not null,
  notes text,
  ip_address text,
  created_at timestamptz default now()
);

create table notifications_log (
  id uuid default gen_random_uuid() primary key,
  recipient_id uuid,
  recipient_type text,
  channel text,
  message_body text,
  status text default 'sent',
  sent_at timestamptz default now()
);

-- RLS
alter table profiles enable row level security;
alter table documents enable row level security;
alter table camp_registrations enable row level security;

create policy "users read own profile"
  on profiles for select using (auth.uid() = id);
create policy "users insert own profile"
  on profiles for insert with check (auth.uid() = id);
create policy "users update own profile"
  on profiles for update using (auth.uid() = id);
create policy "users read own documents"
  on documents for select using (
    auth.uid() = (select id from profiles where id = profile_id)
  );
create policy "users insert own documents"
  on documents for insert with check (
    auth.uid() = (select id from profiles where id = profile_id)
  );
