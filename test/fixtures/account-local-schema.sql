-- Isolated local test schema, not a production migration.
-- Refuse to run on a populated account database.
do $$begin if exists(select 1 from auth.users) then raise exception 'Test schema requires a fresh local auth database';end if;end$$;
create table public.bowlboard_data(user_id uuid primary key references auth.users(id) on delete cascade,data jsonb not null);
alter table public.bowlboard_data enable row level security;
revoke all on public.bowlboard_data from public,anon,authenticated;
create table public.bowlboard_sync_v2 (
 user_id uuid primary key references auth.users(id) on delete cascade,
 data jsonb not null check(jsonb_typeof(data)='object' and jsonb_typeof(data->'games')='array'),
 updated_at timestamptz not null default now(),revision bigint not null default 1 check(revision>=1));
alter table public.bowlboard_sync_v2 enable row level security;
revoke all on public.bowlboard_sync_v2 from public,anon,authenticated;
grant select,insert,update on public.bowlboard_sync_v2 to authenticated;
create policy sync_v2_select on public.bowlboard_sync_v2 for select to authenticated using((select auth.uid())=user_id);
create policy sync_v2_insert on public.bowlboard_sync_v2 for insert to authenticated with check((select auth.uid())=user_id and revision=1);
create policy sync_v2_update on public.bowlboard_sync_v2 for update to authenticated using((select auth.uid())=user_id) with check((select auth.uid())=user_id);
create function public.bowlboard_sync_v2_revision() returns trigger language plpgsql security invoker set search_path='' as $$begin if new.user_id<>old.user_id or new.revision<>old.revision+1 then raise exception 'Invalid sync revision' using errcode='23514';end if;new.updated_at=now();return new;end$$;
revoke all on function public.bowlboard_sync_v2_revision() from public,anon,authenticated;
create trigger enforce_sync_v2_revision before update on public.bowlboard_sync_v2 for each row execute function public.bowlboard_sync_v2_revision();
-- Mirror hosted deletion behavior. FK cascade also removes v2 records.
create function public.delete_my_bowlboard_account() returns void language plpgsql security definer set search_path='public','auth' as $$begin delete from public.bowlboard_data where user_id=auth.uid();delete from auth.users where id=auth.uid();end$$;
revoke all on function public.delete_my_bowlboard_account() from public,anon,authenticated;
grant execute on function public.delete_my_bowlboard_account() to authenticated;
notify pgrst,'reload schema';
