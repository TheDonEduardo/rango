-- Rango: tabla de progreso para las cuentas (ver src/sync.js y docs/persistencia.md).
-- Ejecútalo una vez en el editor SQL del proyecto de Supabase (región de Irlanda).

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

-- ============================================================================================================
-- Suscripciones de Rango Plus (Stripe; ver docs/pagos.md). La escribe SOLO el webhook (Edge Function «stripe-webhook», con
-- la clave service_role). El usuario solo puede LEER su fila: nunca insertar, modificar ni borrar.
-- ============================================================================================================
create table if not exists public.suscripciones (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer text unique,
  stripe_subscription text,
  precio text check (precio is null or precio in ('mensual', 'anual', 'fundadores')),
  estado text not null,           -- estado de Stripe: trialing, active, past_due, canceled, incomplete, incomplete_expired, unpaid, paused
  fin_periodo timestamptz,
  cancela_al_final boolean not null default false,
  actualizado timestamptz not null default now(),
  fallo_desde timestamptz         -- primer cobro fallido (past_due); lo pone el webhook y lo limpia al salir de ese estado
);
alter table public.suscripciones add column if not exists fallo_desde timestamptz;
create index if not exists suscripciones_subscription on public.suscripciones (stripe_subscription);

revoke all on public.suscripciones from anon, authenticated;
grant select on public.suscripciones to authenticated;
grant all on public.suscripciones to service_role;

alter table public.suscripciones enable row level security;
drop policy if exists "suscripcion propia" on public.suscripciones;
create policy "suscripcion propia" on public.suscripciones
  for select to authenticated
  using (auth.uid() = user_id);
-- Sin políticas de insert/update/delete y sin esos privilegios: solo service_role (que se salta RLS) escribe.

-- Borrado de cuenta desde la app (RGPD): elimina el usuario y, en cascada, su progreso y su fila de suscripciones.
-- Con una suscripción de pago viva que NO esté ya marcada para cancelarse (o un pago `incomplete` de hace menos de 1 h), se niega («suscripcion_activa»): hay que cancelarla
-- antes desde «Gestionar suscripción» (portal de Stripe); si no, Stripe seguiría cobrando a una cuenta que ya no existe.
create or replace function public.borrar_cuenta()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.suscripciones
    where user_id = auth.uid()
      and (
        (estado in ('trialing', 'active', 'past_due', 'unpaid', 'paused') and not cancela_al_final)
        -- un pago recién iniciado (Checkout abierto o webhook por llegar) tampoco deja borrar durante una hora
        or (estado = 'incomplete' and actualizado > now() - interval '1 hour')
      )
  ) then
    raise exception 'suscripcion_activa';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.borrar_cuenta() from public, anon;
grant execute on function public.borrar_cuenta() to authenticated;

-- ===== Medición de uso propia (recuentos diarios agregados; ver supabase/functions/medir) =====
-- Medición de uso propia: SOLO recuentos diarios agregados (nunca filas por persona, ni identificadores, ni IP).
-- La escribe únicamente la Edge Function «medir» con la clave service_role; anon y authenticated no ven ni tocan nada.
create table if not exists public.metricas (
  dia date not null,
  evento text not null,
  ruta text not null default '',
  origen text not null default '',
  n integer not null default 0,
  primary key (dia, evento, ruta, origen)
);
alter table public.metricas enable row level security;
-- Sin políticas: RLS niega todo a anon/authenticated; además se les quitan los privilegios.
revoke all on public.metricas from anon, authenticated;

-- Suma 1 al recuento del día actual (Europe/Madrid). Valida otra vez la lista blanca de eventos, rutas y canales de origen (defensa en
-- profundidad): un origen fuera de la lista cerrada se guarda como «otro», para que ningún valor por persona (un utm propio) quede registrado.
create or replace function public.sumar_metrica(p_evento text, p_ruta text default '', p_origen text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dia date := (now() at time zone 'Europe/Madrid')::date;
  v_ruta text := coalesce(p_ruta, '');
  v_origen text := coalesce(p_origen, '');
begin
  if p_evento is null or p_evento not in ('visita', 'leccion1', 'cuenta_creada', 'leccion', 'video') then
    raise exception 'evento';
  end if;
  if v_ruta not in ('', 'basico', 'pasiva', 'fundamental', 'tecnico', 'derivados', 'personal', 'materias', 'cripto') then
    raise exception 'ruta';
  end if;
  if v_origen not in ('', 'tiktok', 'instagram', 'youtube', 'x', 'facebook', 'threads', 'whatsapp', 'telegram', 'reddit', 'linkedin', 'google', 'bing', 'duckduckgo', 'email', 'otro') then
    v_origen := 'otro';
  end if;
  insert into public.metricas as m (dia, evento, ruta, origen, n)
  values (v_dia, p_evento, v_ruta, v_origen, 1)
  on conflict (dia, evento, ruta, origen) do update set n = m.n + 1;
end;
$$;
revoke all on function public.sumar_metrica(text, text, text) from public, anon, authenticated;
grant execute on function public.sumar_metrica(text, text, text) to service_role;
