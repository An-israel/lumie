-- Home hero redesign (owner's choice, design B): editable headline and a
-- photo slideshow. Text is the owner's to change in Admin → Content.
insert into public.settings (key, value, description) values
  ('hero_kicker',          '"Made for Lagos power cuts"', 'Small line above the home headline'),
  ('hero_headline',        '"Light off."',                'Home headline, first part (white)'),
  ('hero_headline_accent', '"Breeze on."',                'Home headline, second part (yellow)'),
  ('hero_subline',         '"The rechargeable table fan with a built-in LED light. Order in a minute, we confirm on WhatsApp, and you pay when it arrives."',
                                                          'Sentence under the home headline'),
  ('hero_slides',          '[]',                          'Home slideshow photos (media URLs, in order)')
on conflict (key) do nothing;
