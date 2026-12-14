-- Portada aprobada por la firma (2026-12-13): los tres socios en fotos fijas y texto corto.
-- Solo agrega/cambia claves dentro de contenido_sitio 'portada'; no borra nada.
update public.contenido_sitio
set valor = valor || '{"sello":"Abogados & Contadores · Valledupar","bajada":"","columnas":["assets/img/fotos/daniel-lado.jpg","assets/img/fotos/gustavo-frente.jpg","assets/img/fotos/luis-frente.jpg"]}'::jsonb,
    actualizado = now()
where clave = 'portada';
