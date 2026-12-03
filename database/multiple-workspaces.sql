-- Run once in the existing Supabase project before deploying the updated app.
-- The original table is retained as a backup; run this migration again only
-- before deleting migrated workspaces, to avoid recreating deleted legacy rows.
begin;

create table if not exists public.workshop_workspaces (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  layout jsonb not null check (jsonb_typeof(layout) = 'object'),
  revision bigint not null default 1,
  updated_at timestamptz not null default now(),
  legacy_user_id uuid unique references auth.users(id) on delete cascade
);

insert into public.workshop_workspaces (id, user_id, name, layout, revision, updated_at, legacy_user_id)
select gen_random_uuid(), user_id, 'My workspace', layout, revision, updated_at, user_id
from public.seshat3dworkspace
on conflict (legacy_user_id) do nothing;

alter table public.workshop_workspaces enable row level security;
revoke all on public.workshop_workspaces from anon, authenticated;
grant select, insert, update on public.workshop_workspaces to authenticated;
drop policy if exists "Users read their workspaces" on public.workshop_workspaces;
drop policy if exists "Users create their workspaces" on public.workshop_workspaces;
drop policy if exists "Users update their workspaces" on public.workshop_workspaces;
create policy "Users read their workspaces" on public.workshop_workspaces
  for select to authenticated using (user_id = auth.uid());
create policy "Users create their workspaces" on public.workshop_workspaces
  for insert to authenticated with check (user_id = auth.uid() and legacy_user_id is null);
create policy "Users update their workspaces" on public.workshop_workspaces
  for update to authenticated using (user_id = auth.uid())
  with check (user_id = auth.uid() and (legacy_user_id is null or legacy_user_id = auth.uid()));

create table if not exists public.workshop_item_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item jsonb not null check (jsonb_typeof(item) = 'object'),
  created_at timestamptz not null default now()
);
alter table public.workshop_item_templates enable row level security;
revoke all on public.workshop_item_templates from anon, authenticated;
grant select, insert, delete on public.workshop_item_templates to authenticated;
drop policy if exists "Users read their item templates" on public.workshop_item_templates;
drop policy if exists "Users create their item templates" on public.workshop_item_templates;
drop policy if exists "Users delete their item templates" on public.workshop_item_templates;
create policy "Users read their item templates" on public.workshop_item_templates
  for select to authenticated using (user_id = auth.uid());
create policy "Users create their item templates" on public.workshop_item_templates
  for insert to authenticated with check (user_id = auth.uid());
create policy "Users delete their item templates" on public.workshop_item_templates
  for delete to authenticated using (user_id = auth.uid());

create or replace function public.save_workshop_workspace(
  p_id uuid, p_name text, p_layout jsonb, p_revision bigint
)
returns bigint language plpgsql security invoker set search_path = public, pg_temp
as $$
declare next_revision bigint;
begin
  if auth.uid() is null then raise exception 'Sign in to save your workspace'; end if;
  if jsonb_typeof(p_layout) is distinct from 'object' then raise exception 'Invalid workspace layout'; end if;
  if p_revision = 0 then
    insert into public.workshop_workspaces(id, user_id, name, layout)
    values (p_id, auth.uid(), p_name, p_layout)
    on conflict (id) do nothing
    returning revision into next_revision;
  else
    update public.workshop_workspaces
      set layout = p_layout, revision = revision + 1, updated_at = now()
      where id = p_id and user_id = auth.uid() and revision = p_revision
      returning revision into next_revision;
  end if;
  if next_revision is null then
    raise exception 'Workspace changed on another device. Reload before saving.';
  end if;
  return next_revision;
end;
$$;
revoke all on function public.save_workshop_workspace(uuid, text, jsonb, bigint) from public, anon;
grant execute on function public.save_workshop_workspace(uuid, text, jsonb, bigint) to authenticated;
commit;
