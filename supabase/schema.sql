-- My IDE database schema

-- Enable UUID extension
create extension if not exists "uuid-ossp";

-- Create profiles table
create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text not null,
  full_name text,
  role text not null default 'user' check (role in ('user', 'admin', 'super_admin')),
  departments text[] default '{}',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Helper functions to prevent infinite recursion in RLS policies
create or replace function public.is_super_admin(user_id uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.profiles
    where id = user_id and role = 'super_admin'
  );
end;
$$ language plpgsql security definer;

create or replace function public.is_admin_or_super(user_id uuid)
returns boolean as $$
begin
  return exists (
    select 1 from public.profiles
    where id = user_id and role in ('admin', 'super_admin')
  );
end;
$$ language plpgsql security definer;

-- Enable RLS on profiles
alter table public.profiles enable row level security;

-- Create profiles policies
create policy "Public profiles are viewable by authenticated users"
  on public.profiles for select
  to authenticated
  using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id);

create policy "Super Admins can manage all profiles"
  on public.profiles for all
  to authenticated
  using (public.is_super_admin(auth.uid()));

-- Create courses table
create table public.courses (
  id uuid default gen_random_uuid() primary key,
  title text not null,
  description text,
  thumbnail_url text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS on courses
alter table public.courses enable row level security;

-- Create courses policies
create policy "Courses are viewable by authenticated users"
  on public.courses for select
  to authenticated
  using (true);

create policy "Admins and Super Admins can manage courses"
  on public.courses for all
  to authenticated
  using (public.is_admin_or_super(auth.uid()));

-- Create modules table
create table public.modules (
  id uuid default gen_random_uuid() primary key,
  course_id uuid references public.courses(id) on delete cascade not null,
  title text not null,
  sort_order integer not null default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS on modules
alter table public.modules enable row level security;

-- Create modules policies
create policy "Modules are viewable by authenticated users"
  on public.modules for select
  to authenticated
  using (true);

create policy "Admins and Super Admins can manage modules"
  on public.modules for all
  to authenticated
  using (public.is_admin_or_super(auth.uid()));

-- Create lessons table
create table public.lessons (
  id uuid default gen_random_uuid() primary key,
  module_id uuid references public.modules(id) on delete cascade not null,
  title text not null,
  description text,
  video_url text not null, -- Video ID or Full URL
  video_source text not null default 'youtube' check (video_source in ('youtube', 'google-drive')),
  duration integer not null default 0, -- in seconds
  sort_order integer not null default 0,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Enable RLS on lessons
alter table public.lessons enable row level security;

-- Create lessons policies
create policy "Lessons are viewable by authenticated users"
  on public.lessons for select
  to authenticated
  using (true);

create policy "Admins and Super Admins can manage lessons"
  on public.lessons for all
  to authenticated
  using (public.is_admin_or_super(auth.uid()));

-- Create user progress table
create table public.user_progress (
  user_id uuid references public.profiles(id) on delete cascade not null,
  lesson_id uuid references public.lessons(id) on delete cascade not null,
  completed boolean default false not null,
  completed_at timestamp with time zone,
  last_position integer default 0 not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  primary key (user_id, lesson_id)
);

-- Enable RLS on user_progress
alter table public.user_progress enable row level security;

-- Create user_progress policies
create policy "Users can view their own progress"
  on public.user_progress for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can manage their own progress"
  on public.user_progress for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Admins and Super Admins can view all progress"
  on public.user_progress for select
  to authenticated
  using (public.is_admin_or_super(auth.uid()));

-- Create time tracking logs table
create table public.time_tracking_logs (
  user_id uuid references public.profiles(id) on delete cascade not null,
  lesson_id uuid references public.lessons(id) on delete cascade not null,
  seconds_watched integer default 0 not null,
  last_tracked_at timestamp with time zone default timezone('utc'::text, now()) not null,
  primary key (user_id, lesson_id)
);

-- Enable RLS on time_tracking_logs
alter table public.time_tracking_logs enable row level security;

-- Create time_tracking_logs policies
create policy "Users can view their own time tracking logs"
  on public.time_tracking_logs for select
  to authenticated
  using (auth.uid() = user_id);

create policy "Users can upsert their own logs"
  on public.time_tracking_logs for all
  to authenticated
  using (auth.uid() = user_id);

create policy "Admins and Super Admins can view all logs"
  on public.time_tracking_logs for select
  to authenticated
  using (public.is_admin_or_super(auth.uid()));

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, full_name, role, departments)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'role', 'user'),
    coalesce(array(select jsonb_array_elements_text(new.raw_user_meta_data->'departments')), '{}')
  );
  return new;
end;
$$ language plpgsql security definer;

-- Trigger to execute when a new user is created in auth
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Enable pgcrypto extension for bcrypt passwords
create extension if not exists pgcrypto;

-- Administrative function: superadmin can delete any auth user and cascade delete profiles
create or replace function public.delete_user_by_admin(target_user_id uuid)
returns void as $$
begin
  if public.is_super_admin(auth.uid()) then
    delete from auth.users where id = target_user_id;
  else
    raise exception 'Unauthorized: Only super_admins can delete users.';
  end if;
end;
$$ language plpgsql security definer;

-- Administrative function: superadmin can reset any user's password directly in auth.users
create or replace function public.update_user_password_by_admin(target_user_id uuid, new_password text)
returns void as $$
begin
  if public.is_super_admin(auth.uid()) then
    update auth.users
    set encrypted_password = crypt(new_password, gen_salt('bf', 10))
    where id = target_user_id;
  else
    raise exception 'Unauthorized: Only super_admins can update passwords.';
  end if;
end;
$$ language plpgsql security definer;

