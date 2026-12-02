-- Apply once to the same Supabase project used by SeShat Hub.
create extension if not exists pgcrypto with schema extensions;

create table public.seshat_3d_workspaces (
    id uuid primary key default gen_random_uuid(),
    owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    name text not null check (length(trim(name)) between 1 and 120),
    width integer not null default 120 check (width between 12 and 1200),
    depth integer not null default 120 check (depth between 12 and 1200),
    height integer not null default 120 check (height between 12 and 1200),
    boxes jsonb not null default '[]'::jsonb check (jsonb_typeof(boxes) = 'array'),
    revision integer not null default 0,
    updated_at timestamptz not null default now()
);

alter table public.seshat_3d_workspaces enable row level security;

create policy "Owners manage their own workspaces"
    on public.seshat_3d_workspaces
    for all to authenticated
    using ((select auth.uid()) = owner_id)
    with check ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.seshat_3d_workspaces to authenticated;

-- Share token hashes are never readable through the client API.
create table public.seshat_3d_workspace_shares (
    workspace_id uuid primary key references public.seshat_3d_workspaces(id) on delete cascade,
    token_hash bytea not null unique
);
alter table public.seshat_3d_workspace_shares enable row level security;
revoke all on public.seshat_3d_workspace_shares from public, anon, authenticated;

create function public.seshat_3d_create_share(p_workspace_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
    token text;
begin
    if not exists (
        select 1 from public.seshat_3d_workspaces
        where id = p_workspace_id and owner_id = (select auth.uid())
    ) then
        raise exception 'Workspace not found or access denied';
    end if;
    token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');
    insert into public.seshat_3d_workspace_shares (workspace_id, token_hash)
    values (p_workspace_id, extensions.digest(token, 'sha256'))
    on conflict (workspace_id) do update set token_hash = excluded.token_hash;
    return token;
end;
$$;

create function public.seshat_3d_revoke_share(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not exists (
        select 1 from public.seshat_3d_workspaces
        where id = p_workspace_id and owner_id = (select auth.uid())
    ) then
        raise exception 'Workspace not found or access denied';
    end if;
    delete from public.seshat_3d_workspace_shares where workspace_id = p_workspace_id;
end;
$$;

create function public.seshat_3d_read_shared(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
    select pg_catalog.jsonb_build_object('name', w.name, 'boxes', w.boxes, 'width', w.width, 'depth', w.depth, 'height', w.height)
    from public.seshat_3d_workspaces w
    join public.seshat_3d_workspace_shares s on s.workspace_id = w.id
    where p_token ~ '^[0-9a-f]{64}$'
      and s.token_hash = extensions.digest(p_token, 'sha256')
$$;

revoke all on function public.seshat_3d_create_share(uuid) from public;
revoke all on function public.seshat_3d_revoke_share(uuid) from public;
revoke all on function public.seshat_3d_read_shared(text) from public;
grant execute on function public.seshat_3d_create_share(uuid) to authenticated;
grant execute on function public.seshat_3d_revoke_share(uuid) to authenticated;
grant execute on function public.seshat_3d_read_shared(text) to anon, authenticated;
