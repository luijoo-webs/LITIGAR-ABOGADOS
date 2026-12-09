-- Tareas: pendientes de casos, de oficina y de cualquier otra cosa, asignables a una persona.
-- Reemplaza en el panel a las actividades de caso (se copian aquí las que existan).
begin;

create table public.tareas (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 2 and 200),
  detalle text not null default '' check (char_length(detalle) <= 2000),
  tipo text not null default 'oficina' check (tipo in ('caso', 'oficina', 'otro')),
  caso_id uuid references public.casos (id) on delete cascade,
  asignado_a uuid references public.perfiles (id) on delete set null,
  creado_por uuid default auth.uid() references public.perfiles (id) on delete set null,
  vence date,
  urgente boolean not null default false,
  hecha boolean not null default false,
  hecha_en timestamptz,
  creado timestamptz not null default now(),
  check ((tipo = 'caso') = (caso_id is not null))
);
create index tareas_asignado on public.tareas (asignado_a) where not hecha;
create index tareas_caso on public.tareas (caso_id);

-- Marca la hora en que se cumplió
create or replace function public.tarea_hecha() returns trigger language plpgsql as $$
begin
  if new.hecha and not coalesce(old.hecha, false) then new.hecha_en := now(); end if;
  if not new.hecha then new.hecha_en := null; end if;
  return new;
end $$;
create trigger t_tarea_hecha before insert or update on public.tareas for each row execute function public.tarea_hecha();
create trigger t_auditar after insert or update or delete on public.tareas for each row execute function public.auditar();

alter table public.tareas enable row level security;
-- Ve: el admin todo; los demás, las suyas, las que creó, las libres y las de sus casos
create policy tareas_ver on public.tareas for select to authenticated using (
  public.es_staff() and (public.es_admin() or asignado_a = auth.uid() or creado_por = auth.uid() or asignado_a is null
    or (caso_id is not null and public.puede_ver_caso(caso_id))));
create policy tareas_crear on public.tareas for insert to authenticated with check (
  public.es_staff() and creado_por = auth.uid() and (caso_id is null or public.puede_ver_caso(caso_id)));
create policy tareas_editar on public.tareas for update to authenticated using (
  public.es_staff() and (public.es_admin() or asignado_a = auth.uid() or creado_por = auth.uid() or asignado_a is null
    or (caso_id is not null and public.puede_ver_caso(caso_id))))
  with check (public.es_staff());
create policy tareas_borrar on public.tareas for delete to authenticated using (public.es_admin() or creado_por = auth.uid());

-- Las actividades de caso que ya existan pasan a ser tareas del caso
insert into public.tareas (titulo, tipo, caso_id, asignado_a, creado_por, vence, hecha, creado)
select a.texto, 'caso', a.caso_id, c.responsable_id, a.creada_por, a.fecha, a.hecha, a.creada
from public.actividades_caso a join public.casos c on c.id = a.caso_id;

commit;
