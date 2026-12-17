-- Rol «contador» en el panel: mismo acceso que el abogado (editar el contenido del sitio).
begin;
alter table public.perfiles drop constraint perfiles_rol_check;
alter table public.perfiles add constraint perfiles_rol_check check (rol in ('admin', 'abogado', 'contador', 'asistente'));

create or replace function public.nuevo_usuario() returns trigger language plpgsql security definer set search_path = public as $$
declare r text := new.raw_app_meta_data ->> 'rol';
begin
  insert into public.perfiles (id, nombre, correo, rol, activo)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nombre', ''), new.email,
          case when r in ('admin', 'abogado', 'contador', 'asistente') then r end, coalesce(r in ('admin', 'abogado', 'contador', 'asistente'), false))
  on conflict (id) do nothing;
  return new;
end $$;
commit;

select pg_get_constraintdef(oid) as regla,
  pg_get_functiondef('public.nuevo_usuario()'::regprocedure) like '%contador%' as alta_lista
from pg_constraint where conname = 'perfiles_rol_check';
