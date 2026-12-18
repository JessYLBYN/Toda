-- Only the release service may see these rows. No changes to language data.
begin;
create table public.toda_releases (
  version text primary key check (version ~ '^(0|[1-9][0-9]{0,8})([.](0|[1-9][0-9]{0,8})){2}$'),
  notes text not null check (char_length(notes) between 1 and 4000),
  download_url text not null check (download_url like 'https://%'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  bytes integer not null check (bytes between 1 and 536870912),
  parts text[] not null check (cardinality(parts) = (bytes + 5242879) / 5242880),
  published_at timestamptz not null default now(),
  version_parts integer[] generated always as (string_to_array(version, '.')::integer[]) stored
);
create index toda_releases_latest on public.toda_releases (version_parts desc);
alter table public.toda_releases enable row level security;
revoke all on public.toda_releases from public, anon, authenticated, service_role;
grant select, insert on public.toda_releases to service_role;
commit;
