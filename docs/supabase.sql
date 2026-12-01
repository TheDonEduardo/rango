-- Rango: tabla de progreso para las cuentas (ver src/sync.js y docs/persistencia.md).
-- Ejecútalo una vez en el editor SQL del proyecto de Supabase (región de Frankfurt).

create table if not exists public.progreso (
  user_id uuid primary key references auth.users (id) on delete cascade,
  estado jsonb not null,
  actualizado timestamptz not null default now(),
  -- La app no sube más de ~900 KB; el servidor corta en 1 MiB para que nadie use la tabla como almacén.
  constraint progreso_tamano check (octet_length(estado::text) <= 1048576)
);
-- Si la tabla ya existía sin la restricción:
--   alter table public.progreso add constraint progreso_tamano check (octet_length(estado::text) <= 1048576);

-- La hora de «actualizado» la pone el servidor (el cliente no puede falsearla).
create or replace function public.progreso_actualizado()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.actualizado := now();
  return new;
end;
$$;
drop trigger if exists progreso_actualizado on public.progreso;
create trigger progreso_actualizado
  before insert or update on public.progreso
  for each row execute function public.progreso_actualizado();

-- Sin sesión (rol anon) no se toca esta tabla: solo el rol authenticated, y con la política de abajo.
revoke all on public.progreso from anon, authenticated;
-- RLS no cubre TRUNCATE (ni otros permisos de tabla): se concede solo lo que la app usa.
grant select, insert, update, delete on public.progreso to authenticated;

-- Cada usuario solo puede leer y escribir su propia fila.
alter table public.progreso enable row level security;
drop policy if exists "progreso propio" on public.progreso;
create policy "progreso propio" on public.progreso
  for all to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- Borrado de cuenta desde la app (RGPD): elimina el usuario y, en cascada, su progreso.
create or replace function public.borrar_cuenta()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.borrar_cuenta() from public, anon;
grant execute on function public.borrar_cuenta() to authenticated;
