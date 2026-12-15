-- Profile photos, so everyone knows who's who.
-- Files live in the private photos bucket at  <church id>/people/<random id>.jpg
-- Everyone on the team can see them. People set their own; staff can set anyone's.
alter table public.members add column photo text;

create or replace function public.check_member_photo()
returns trigger language plpgsql as $$
begin
  if new.photo is not null and new.photo !~ ('^' || new.church_id::text || '/people/[0-9a-f-]{36}\.jpg$') then
    raise exception 'Profile photo must be in this team''s people folder';
  end if;
  return new;
end $$;
create trigger check_member_photo before insert or update of photo on public.members
  for each row execute function public.check_member_photo();

create or replace function public.can_see_photo(path text)
returns boolean language sql stable security definer set search_path = public as $$
  select case split_part(path, '/', 2)
    when 'wins' then public.is_member(nullif(split_part(path, '/', 1), '')::uuid)
    when 'people' then public.is_member(nullif(split_part(path, '/', 1), '')::uuid)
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
  select path ~ '^[0-9a-f-]{36}/(wins|problems|people)/[0-9a-f-]{36}\.jpg$'
    and public.is_member(split_part(path, '/', 1)::uuid)
$$;
