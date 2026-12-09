-- Permite eliminar solicitudes que no llegaron a nada (spam, pruebas, personas que no contrataron).
-- Solo las que no se convirtieron en caso; el borrado queda en la auditoría.
create policy citas_borrar on public.citas for delete to authenticated
  using ((public.gestiona_bandeja() or asignado_a = auth.uid()) and caso_id is null);
