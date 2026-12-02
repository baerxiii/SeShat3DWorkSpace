-- Run in the SQL editor of the dedicated SeShat Supabase project.
begin;

create table if not exists public.seshat3dworkspace (
  user_id uuid primary key references auth.users(id) on delete cascade,
  layout jsonb not null,
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);

alter table public.seshat3dworkspace enable row level security;
revoke all on public.seshat3dworkspace from anon, authenticated;
grant select, insert, update on public.seshat3dworkspace to authenticated;

drop policy if exists "Users read their workspace" on public.seshat3dworkspace;
drop policy if exists "Users create their workspace" on public.seshat3dworkspace;
drop policy if exists "Users update their workspace" on public.seshat3dworkspace;
create policy "Users read their workspace" on public.seshat3dworkspace
  for select to authenticated using (user_id = auth.uid());
create policy "Users create their workspace" on public.seshat3dworkspace
  for insert to authenticated with check (user_id = auth.uid());
create policy "Users update their workspace" on public.seshat3dworkspace
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.save_workspace(p_layout jsonb, p_revision bigint)
returns bigint
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare next_revision bigint;
begin
  if auth.uid() is null then raise exception 'Sign in to save your workspace'; end if;
  if jsonb_typeof(p_layout) is distinct from 'object' then raise exception 'Invalid workspace layout'; end if;
  if p_revision = 0 then
    insert into public.seshat3dworkspace(user_id, layout)
    values (auth.uid(), p_layout)
    on conflict (user_id) do nothing
    returning revision into next_revision;
  else
    update public.seshat3dworkspace
      set layout = p_layout, revision = revision + 1, updated_at = now()
      where user_id = auth.uid() and revision = p_revision
      returning revision into next_revision;
  end if;
  if next_revision is null then
    raise exception 'Workspace changed on another device. Reload before saving.';
  end if;
  return next_revision;
end;
$$;
revoke all on function public.save_workspace(jsonb, bigint) from public, anon;
grant execute on function public.save_workspace(jsonb, bigint) to authenticated;
commit;
