-- Contract step of the library categories change (odd/tasks/e19-library-categories.md T6).
-- 20261210130000_library_categories.sql moved every item to library_item_categories and kept the
-- old column, its position and the enum only so the app still running during that deploy kept
-- working. Every environment now runs code that reads library_item_categories alone.
alter table public.library_items drop column category;
alter table public.library_items drop column position;
drop type public.library_category;
