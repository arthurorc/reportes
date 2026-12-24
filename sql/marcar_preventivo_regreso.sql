-- Regresa marcar_preventivo a como estaba el 22 dic 2026
CREATE OR REPLACE FUNCTION public.marcar_preventivo()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id text;
begin
  if new.borrado is not null then
    update public.preventivos set hecho_fecha=null, hecho_por=null, reporte_id=null, origen=null, actualizado=now()
      where reporte_id = new.id and origen='reporte';
    return new;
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
