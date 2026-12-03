-- New creations start on Chill. The app always sends audio_style, so this only matches
-- the column default to the app's. Existing rows are not changed.
ALTER TABLE public.generations ALTER COLUMN audio_style SET DEFAULT 'chill';
