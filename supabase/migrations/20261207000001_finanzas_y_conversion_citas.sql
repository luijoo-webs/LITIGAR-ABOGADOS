-- Panel: finanzas de la firma y conversión de una solicitud del sitio (tabla citas) en cliente y caso.

-- ---------- Finanzas ----------
-- Un solo libro: honorarios pactados (lo que se cobra), pagos recibidos y gastos.
-- Honorarios y pagos pertenecen a un caso; un gasto puede ser de un caso o general de la oficina.
create table public.finanzas (
  id uuid primary key default gen_random_uuid(),
  tipo text not null check (tipo in ('honorario', 'pago', 'gasto')),
  caso_id uuid references public.casos (id) on delete restrict,
  concepto text not null check (length(concepto) between 2 and 200),
  valor numeric(14, 2) not null check (valor > 0 and valor < 1e12),
  fecha date not null default current_date,
  vence date,
  medio text check (medio in ('transferencia', 'efectivo', 'consignacion', 'tarjeta', 'otro')),
  referencia text not null default '' check (length(referencia) <= 120),
  creado_por uuid default auth.uid() references public.perfiles (id) on delete set null,
  creado timestamptz not null default now(),
  check (tipo = 'gasto' or caso_id is not null)
);
create index on public.finanzas (caso_id);
create index on public.finanzas (fecha desc);

-- Solo administradores: los valores de honorarios son información reservada de la firma.
alter table public.finanzas enable row level security;
create policy finanzas_admin on public.finanzas for all to authenticated using (public.es_admin()) with check (public.es_admin());
create trigger t_auditar after insert or update or delete on public.finanzas for each row execute function public.auditar();

-- ---------- Solicitud del sitio → cliente y caso ----------
alter table public.citas add column caso_id uuid references public.casos (id) on delete set null;

create or replace function public.convertir_cita(p_cita uuid, p_titulo text, p_area text default null, p_responsable uuid default null)
returns text language plpgsql security definer set search_path = public as $$
declare c public.citas; v_cli uuid; v_resp uuid; v_caso public.casos;
begin
  select * into c from public.citas where id = p_cita for update;
  if not found then raise exception 'Solicitud no encontrada'; end if;
  if not (public.gestiona_bandeja() or c.asignado_a = auth.uid()) then raise exception 'Sin permiso para convertir esta solicitud'; end if;
  if c.caso_id is not null then raise exception 'Esta solicitud ya tiene un caso abierto'; end if;
  if length(trim(coalesce(p_titulo, ''))) < 3 then raise exception 'Escriba el título del caso'; end if;

  v_resp := coalesce(p_responsable, c.asignado_a, auth.uid());
  if v_resp <> auth.uid() and not public.gestiona_bandeja() then raise exception 'Solo puede abrir el caso a su nombre'; end if;
  if not exists (select 1 from public.perfiles where id = v_resp and activo and rol in ('admin', 'abogado')) then
    raise exception 'El responsable debe ser un abogado o administrador activo';
  end if;

  -- Si la persona ya es cliente (mismo correo) se reutiliza su ficha.
  select id into v_cli from public.clientes where lower(correo) = lower(c.correo) order by creado limit 1;
  if v_cli is null then
    insert into public.clientes (nombre, tipo, telefono, correo, creado_por)
    values (left(c.nombre || ' ' || c.apellido, 160), 'natural', c.telefono, c.correo, auth.uid()) returning id into v_cli;
  end if;

  insert into public.casos (cliente_id, responsable_id, especialidad_id, titulo, descripcion)
  values (v_cli, v_resp, (select id from public.especialidades where id = coalesce(p_area, c.areas[1])), trim(p_titulo), c.mensaje)
  returning * into v_caso;
  insert into public.movimientos_caso (caso_id, texto) values (v_caso.id, 'Caso abierto desde la solicitud ' || c.codigo);
  update public.citas set caso_id = v_caso.id, estado = case when estado = 'cancelada' then estado else 'atendida' end where id = c.id;
  return v_caso.codigo;
end $$;

revoke execute on function public.convertir_cita(uuid, text, text, uuid) from public, anon;
grant execute on function public.convertir_cita(uuid, text, text, uuid) to authenticated;

-- ---------- Bandeja compartida (como en el panel de RG) ----------
-- Todo el equipo ve las solicitudes sin asignar para poder tomarlas; las asignadas solo las ve quien las atiende
-- (y administración/asistentes).
drop policy citas_ver on public.citas;
create policy citas_ver on public.citas for select to authenticated
  using (public.gestiona_bandeja() or asignado_a = auth.uid() or (asignado_a is null and public.es_staff()));

-- Tomar una solicitud de la bandeja (solo si sigue libre: dos personas no pueden tomar la misma).
create or replace function public.tomar_cita(p_cita uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.mi_rol(), '') not in ('admin', 'abogado') then raise exception 'Solo abogados y administradores toman solicitudes'; end if;
  update public.citas set asignado_a = auth.uid() where id = p_cita and asignado_a is null;
  return found;
end $$;

-- Devolver a la bandeja una solicitud propia.
create or replace function public.soltar_cita(p_cita uuid) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.citas set asignado_a = null where id = p_cita and (asignado_a = auth.uid() or public.gestiona_bandeja());
  return found;
end $$;

revoke execute on function public.tomar_cita(uuid), public.soltar_cita(uuid) from public, anon;
grant execute on function public.tomar_cita(uuid), public.soltar_cita(uuid) to authenticated;
