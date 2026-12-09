-- Agenda del equipo: citas, audiencias y reuniones con fecha, hora y duración.
-- Todo el equipo ve la agenda completa (es un calendario compartido de la oficina).
begin;

create table public.agenda (
  id uuid primary key default gen_random_uuid(),
  titulo text not null check (char_length(titulo) between 2 and 160),
  inicio timestamptz not null,
  minutos int not null default 60 check (minutos between 5 and 720),
  tipo text not null default 'cita' check (tipo in ('cita', 'audiencia', 'reunion', 'otro')),
  modalidad text not null default 'presencial' check (modalidad in ('presencial', 'videollamada', 'llamada')),
  con_quien text not null default '' check (char_length(con_quien) <= 160),
  telefono text not null default '' check (char_length(telefono) <= 40),
  lugar text not null default '' check (char_length(lugar) <= 300),
  notas text not null default '' check (char_length(notas) <= 2000),
  para uuid references public.perfiles (id) on delete set null,
  caso_id uuid references public.casos (id) on delete set null,
  creado_por uuid default auth.uid() references public.perfiles (id) on delete set null,
  creado timestamptz not null default now()
);
create index agenda_inicio on public.agenda (inicio);

create trigger t_auditar after insert or update or delete on public.agenda for each row execute function public.auditar();

alter table public.agenda enable row level security;
create policy agenda_ver on public.agenda for select to authenticated using (public.es_staff());
create policy agenda_crear on public.agenda for insert to authenticated with check (public.es_staff() and creado_por = auth.uid());
create policy agenda_editar on public.agenda for update to authenticated
  using (public.es_staff() and (public.es_admin() or creado_por = auth.uid() or para = auth.uid()))
  with check (public.es_staff());
create policy agenda_borrar on public.agenda for delete to authenticated using (public.es_admin() or creado_por = auth.uid() or para = auth.uid());

commit;
