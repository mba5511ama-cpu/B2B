-- مطبق مسبقاً على مشروع aqari. شغله فقط على مشروع جديد فارغ.
-- تسجيل الحسابات يحتاج أيضاً دالة register (منشورة على مشروع aqari).
create table admins(id uuid primary key references auth.users on delete cascade);
create table offices(id uuid primary key references auth.users on delete cascade, full_name text not null, office_name text not null, phone text not null unique, address text not null default '', phone2 text not null default '', active boolean not null default true, created_at timestamptz default now());
create function is_admin() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.admins where id=auth.uid())$$;
create function is_active() returns boolean language sql stable security definer set search_path='' as $$select exists(select 1 from public.offices where id=auth.uid() and active)$$;
create table properties(serial bigint generated always as identity primary key, office_id uuid not null default auth.uid() references offices(id), title text not null default '', type text not null, deal text not null check(deal in('بيع','إيجار')), governorate text not null default '', area text not null default '', price numeric not null default 0, cur text not null default 'د.ع', size numeric, floors int, rooms int, bathrooms int, kitchens int, skylights int, details text, exact_address text, owner_phone text, photos text[] not null default '{}', status text not null default 'متوفر' check(status in('متوفر','محجوز','تم بيعه')), hidden boolean not null default false, created_at timestamptz default now());
create table deal_notes(serial bigint primary key references properties on delete cascade, note text);
create table followups(id bigint generated always as identity primary key, office_id uuid not null default auth.uid() references offices on delete cascade, serial bigint, due date not null, note text);
create table settings(id int primary key default 1 check(id=1), whatsapp text not null default '', phone text not null default '');
insert into settings default values;
create table pulse(id int primary key, at timestamptz default now());
insert into pulse(id) values(1);
alter table admins enable row level security;
alter table offices enable row level security;
alter table properties enable row level security;
alter table deal_notes enable row level security;
alter table followups enable row level security;
alter table settings enable row level security;
alter table pulse enable row level security;
create policy a_self on admins for select to authenticated using(id=auth.uid());
create policy o_read on offices for select to authenticated using(id=auth.uid() or is_admin());
create policy o_admin on offices for update to authenticated using(is_admin());
create policy p_read on properties for select to authenticated using((office_id=auth.uid() and is_active()) or is_admin());
create policy p_add on properties for insert to authenticated with check((office_id=auth.uid() and is_active() and not hidden) or is_admin());
create policy p_edit on properties for update to authenticated using((office_id=auth.uid() and is_active()) or is_admin()) with check(office_id=auth.uid() or is_admin());
create policy p_del on properties for delete to authenticated using(is_admin());
create policy n_admin on deal_notes to authenticated using(is_admin()) with check(is_admin());
create policy f_own on followups to authenticated using(office_id=auth.uid() and is_active()) with check(office_id=auth.uid() and is_active());
create policy s_read on settings for select to anon, authenticated using(true);
create policy s_admin on settings for update to authenticated using(is_admin());
create policy pulse_read on pulse for select to anon, authenticated using(true);
create function guard() returns trigger language plpgsql set search_path='' as $$begin if not public.is_admin() then new.hidden:=old.hidden; new.office_id:=old.office_id; end if; return new; end$$;
create trigger guard before update on properties for each row execute function guard();
create function beat() returns trigger language plpgsql security definer set search_path='' as $$begin update public.pulse set at=now() where id=1; return null; end$$;
create trigger b1 after insert or update or delete on properties for each statement execute function beat();
create trigger b2 after update on settings for each statement execute function beat();
create trigger b3 after update on offices for each statement execute function beat();
create view listings as select serial,title,type,deal,governorate,price,size,rooms,bathrooms,skylights,floors,details,photos,status,created_at from public.properties p where not hidden and status<>'تم بيعه' and exists(select 1 from public.offices o where o.id=p.office_id and o.active);
revoke all on listings from anon, authenticated;
grant select on listings to anon, authenticated;
alter publication supabase_realtime add table pulse;
insert into storage.buckets(id,name,public) values('photos','photos',true);
create policy photo_add on storage.objects for insert to authenticated with check(bucket_id='photos' and (public.is_active() or public.is_admin()));
-- قفل المحافظة لكل مكتب
alter table offices add column governorate text not null default '';
create or replace view listings as select serial,title,type,deal,governorate,price,size,rooms,bathrooms,skylights,floors,details,photos,status,created_at from public.properties p where not hidden and status<>'تم بيعه' and exists(select 1 from public.offices o where o.id=p.office_id and o.active) and p.governorate=(select me.governorate from public.offices me where me.id=auth.uid() and me.active);
revoke all on listings from anon;
create function guard_gov() returns trigger language plpgsql security definer set search_path='' as $$begin if not public.is_admin() then new.governorate:=(select governorate from public.offices where id=auth.uid()); end if; return new; end$$;
create trigger guard_gov before insert or update on properties for each row execute function guard_gov();
-- موقع العقار في العرض
create or replace view listings as select serial,title,type,deal,governorate,price,size,rooms,bathrooms,skylights,floors,details,photos,status,created_at,area from public.properties p where not hidden and status<>'تم بيعه' and exists(select 1 from public.offices o where o.id=p.office_id and o.active) and p.governorate=(select me.governorate from public.offices me where me.id=auth.uid() and me.active);
-- جعل حساب مسجل أدمناً (ضع رقمك):
-- insert into admins select id from offices where phone='07XXXXXXXXX';
