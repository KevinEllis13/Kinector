-- Photos on problems and wins.
-- Name tags are blurred on the phone before upload, so the original never leaves the device.
-- Files live in a private storage bucket at  <church id>/<problems|wins>/<random id>.jpg
-- Problem photos: only people who can see that problem. Win photos: the whole church.

alter table public.problems add column photos text[] not null default '{}' check (cardinality(photos) <= 4);
alter table public.wins add column photos text[] not null default '{}' check (cardinality(photos) <= 4);

insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;

create or replace function public.can_see_photo(path text)
returns boolean language sql stable security definer set search_path = public as $$
  select case split_part(path, '/', 2)
    when 'wins' then public.is_member(nullif(split_part(path, '/', 1), '')::uuid)
    when 'problems' then exists (
      select 1 from public.problems p
      where path = any (p.photos)
        and (public.is_oversight(p.church_id) or p.from_member_id = public.my_member_id(p.church_id))
    )
    else false
  end
$$;

create or replace function public.can_add_photo(path text)
returns boolean language sql stable security definer set search_path = public as $$
  select split_part(path, '/', 2) in ('wins', 'problems')
    and path ~ '^[0-9a-f-]{36}/(wins|problems)/[0-9a-f-]{36}\.jpg$'
    and public.is_member(split_part(path, '/', 1)::uuid)
$$;

create policy "photos read" on storage.objects for select using (bucket_id = 'photos' and public.can_see_photo(name));
create policy "photos add" on storage.objects for insert with check (bucket_id = 'photos' and public.can_add_photo(name));

-- A photo on a problem or win must be in that church's folder of the right kind.
create or replace function public.check_photo_paths()
returns trigger language plpgsql as $$
declare p text;
begin
  foreach p in array new.photos loop
    if split_part(p, '/', 1) <> new.church_id::text or split_part(p, '/', 2) <> tg_argv[0] then
      raise exception 'Photo is in the wrong place' using errcode = 'check_violation';
    end if;
  end loop;
  return new;
end $$;
create trigger check_problem_photos before insert or update of photos on public.problems
  for each row execute function public.check_photo_paths('problems');
create trigger check_win_photos before insert or update of photos on public.wins
  for each row execute function public.check_photo_paths('wins');
