-- APLICADA el 23 dic 2026 (migración preventivo_sigue_fecha_del_reporte). Fecha del preventivo sigue a la del reporte; al borrar un reporte, el rehecho ocupa su lugar. Regreso: marcar_preventivo_regreso.sql
CREATE OR REPLACE FUNCTION public.marcar_preventivo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id text; v record; r_id uuid; r_f date; r_t uuid;
begin
  if new.borrado is not null then
    -- 23 dic: si ya existe el reporte rehecho (mismo equipo, guardado después y sin preventivo), ocupa el lugar del borrado; si no, queda pendiente
    for v in select id, claves, mes, tipo from public.preventivos where reporte_id = new.id and origen='reporte' loop
      r_id := null;
      if v.tipo = 'prev' then
        select x.id, x.fecha, x.tecnico into r_id, r_f, r_t from public.reportes x
          where x.id <> new.id and x.borrado is null and x.tipo_servicio ilike '%PREVENTIVO%' and x.creado > new.creado
            and x.fecha >= date '2026-07-01' and v.mes <= to_char(x.fecha + interval '1 month','YYYY-MM')
            and public.norm_serie(x.serie) = any(v.claves)
            and not exists (select 1 from public.preventivos p where p.reporte_id = x.id)
          order by x.creado limit 1;
      end if;
      if r_id is not null then
        update public.preventivos set hecho_fecha=r_f, hecho_por=r_t, reporte_id=r_id, origen='reporte', actualizado=now() where id = v.id;
      else
        update public.preventivos set hecho_fecha=null, hecho_por=null, reporte_id=null, origen=null, actualizado=now() where id = v.id;
      end if;
    end loop;
    return new;
  end if;
  -- 23 dic: al corregir la fecha del reporte, su preventivo toma la misma fecha (solo el ligado a este reporte; los marcados a mano no se tocan).
  -- Fecha vacía o anterior al 1 jul 2026: el preventivo conserva la que tenía
  if TG_OP = 'UPDATE' and new.fecha is distinct from old.fecha and new.fecha >= date '2026-07-01' then
    update public.preventivos set hecho_fecha=new.fecha, actualizado=now()
      where reporte_id = new.id and origen='reporte' and hecho_fecha is distinct from new.fecha;
  end if;
  if coalesce(new.tipo_servicio,'') not ilike '%PREVENTIVO%' then
    update public.preventivos set hecho_fecha=null, hecho_por=null, reporte_id=null, origen=null, actualizado=now()
      where reporte_id = new.id and origen='reporte' and tipo='prev';
    update public.preventivos set hecho_fecha=null, hecho_por=null, reporte_id=null, origen=null, actualizado=now()
      where reporte_id = new.id and origen='reporte' and tipo='software' and coalesce(new.tipo_servicio,'') !~* 'SEGUIMIENTO|CORTES';
    return new;
  end if;
  -- reabrir y guardar de nuevo un reporte ya existente no marca otro preventivo: solo un reporte nuevo (INSERT) busca preventivo
  if TG_OP <> 'INSERT' then return new; end if;
  if new.fecha is null or new.fecha < date '2026-07-01' then return new; end if;
  if exists (select 1 from public.preventivos where reporte_id = new.id) then return new; end if;
  select id into v_id from public.preventivos
    where tipo='prev' and hecho_fecha is null and public.norm_serie(new.serie) = any(claves)
      and mes <= to_char(new.fecha + interval '1 month','YYYY-MM')
    order by periodo, id limit 1;
  if v_id is not null then
    update public.preventivos set hecho_fecha=new.fecha, hecho_por=new.tecnico, reporte_id=new.id, origen='reporte', actualizado=now() where id=v_id;
  end if;
  return new;
end $function$
;
