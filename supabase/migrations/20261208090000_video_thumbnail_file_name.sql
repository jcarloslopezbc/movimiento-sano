-- Bunny Stream thumbnail file name of a video (its own cover, e.g. "thumbnail_a1b2.jpg"), read from
-- the Bunny API when staff link the video. Null for videos registered earlier: the student library
-- then asks for Bunny's default "thumbnail.jpg". Additive: no existing row or policy changes.
alter table public.videos add column thumbnail_file_name text
  check (thumbnail_file_name is null or (length(thumbnail_file_name) between 1 and 200 and thumbnail_file_name !~ '[/\\]'));

comment on column public.videos.thumbnail_file_name is 'Bunny Stream thumbnailFileName (cover image file under the video guid on the library CDN); null = Bunny default.';
