-- Supabase Schema for TCA Registration Platform

-- 1. Profiles Table
CREATE TABLE profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    dob DATE NOT NULL,
    district TEXT NOT NULL,
    age_group TEXT CHECK (age_group IN ('U14', 'U17', 'U19', 'Senior')),
    role TEXT CHECK (role IN ('player', 'coach', 'support')),
    status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    aadhaar_last4 TEXT NOT NULL,
    aadhaar_encrypted TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Row Level Security for profiles
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own profile" ON profiles FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON profiles FOR UPDATE USING (auth.uid() = id);

-- 2. Documents Table
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    profile_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
    doc_type TEXT CHECK (doc_type IN ('aadhaar', 'photo', 'age_proof', 'noc')),
    storage_path TEXT NOT NULL,
    uploaded_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Row Level Security for documents
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can read own documents" ON documents FOR SELECT USING (
    profile_id IN (SELECT id FROM profiles WHERE id = auth.uid())
);
CREATE POLICY "Users can insert own documents" ON documents FOR INSERT WITH CHECK (
    profile_id IN (SELECT id FROM profiles WHERE id = auth.uid())
);

-- 3. Admins Table
CREATE TABLE admins (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    role TEXT CHECK (role IN ('admin', 'superadmin'))
);

-- Row Level Security for admins
ALTER TABLE admins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read admins" ON admins FOR SELECT USING (
    auth.uid() IN (SELECT id FROM admins)
);

-- 4. Audit Logs Table
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_id UUID REFERENCES admins(id) ON DELETE SET NULL,
    profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Row Level Security for audit_logs
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admins can read audit logs" ON audit_logs FOR SELECT USING (
    auth.uid() IN (SELECT id FROM admins)
);

-- Storage bucket setup (requires superuser, typically run in dashboard)
-- insert into storage.buckets (id, name, public) values ('documents', 'documents', false);
