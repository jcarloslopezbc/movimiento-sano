-- videos.thumbnail_file_name: optional Bunny cover file name, a bare file name only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

select has_column('public', 'videos', 'thumbnail_file_name', 'videos has a thumbnail file name');
select col_is_null('public', 'videos', 'thumbnail_file_name', 'the thumbnail file name is optional');

select lives_ok(
  $$insert into public.videos (provider, provider_id, title, thumbnail_file_name) values ('bunny', 'thumb-test-1', 'Con portada', 'thumbnail_a1.jpg')$$,
  'a bare file name is stored');
select throws_ok(
  $$insert into public.videos (provider, provider_id, title, thumbnail_file_name) values ('bunny', 'thumb-test-2', 'Ruta', '../x.jpg')$$,
  '23514', null, 'a path is rejected');
select throws_ok(
  $$insert into public.videos (provider, provider_id, title, thumbnail_file_name) values ('bunny', 'thumb-test-3', 'Vacío', '')$$,
  '23514', null, 'an empty name is rejected');

select * from finish();
rollback;
