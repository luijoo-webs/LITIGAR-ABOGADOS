-- Pedido de la firma (2026-12-13): quitar a Alexandra Manosalva de "Nuestro equipo" y poner la foto de Laura Barros.
-- Solo cambia la lista de la sección Equipo del sitio (contenido_sitio 'equipo'), conservando el orden; no toca cuentas ni tablas.
update public.contenido_sitio c
set valor = (
      select jsonb_agg(case when e->>'nombre' like 'Laura Patricia Barros%' then e || '{"foto":"assets/img/fotos/laura-frente.jpg"}'::jsonb else e end order by n)
      from jsonb_array_elements(c.valor) with ordinality as t(e, n)
      where e->>'nombre' not like 'Alexandra Manosalva%'
    ),
    actualizado = now()
where c.clave = 'equipo'
returning jsonb_path_query_array(valor, '$[*].nombre') as nombres;
