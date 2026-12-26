# Brand

Twinebrook is a brand of its own. It shares its look with the Meldgrove apps
(theme, components, system fonts, orange) but not their name or logo: texts say
"the Twinebrook team", and no page shows the Meldgrove logo. The sign-in page and
the About card of `@meldgrove/ui` name Meldgrove, so the apps use their own
sign-in page (`packages/client/src/sign-in-page.tsx`) and no About card.

## Logo

Two streams cross, then flow on as one. Together they form a T.

| File                                                                                               | For                                                       |
| -------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [Logo](brand/twinebrook-logo.svg), [white](brand/twinebrook-logo-white.svg)                        | Mark and name, wherever there is room                     |
| [Mark](brand/twinebrook-mark.svg), [white](brand/twinebrook-mark-white.svg)                        | Small spaces, next to the name or where the name is known |
| [Icon](brand/twinebrook-icon.svg)                                                                  | The mark on its tile, from 48 px                          |
| [Small icon](../apps/web/public/favicon.svg), as a component in `packages/client/src/app-tile.tsx` | Browser tabs and the app: thicker strands and wider gaps  |

- One solid color: orange on light backgrounds, white on dark ones and on
  orange. No gradients or other colors.
- Don't use the mark as the first letter of the name: it then reads as
  "winebrook".
- The letters are outlines, so the files need no font.

## Color

Orange `#CD4B0C`, the color of Meldgrove's apps for engaging with people. It
works for white text on it and for small text on white (contrast 4.6). In the
apps it marks the icon only; buttons and links keep the neutral shades of
`@meldgrove/ui`.

## Name

`APP_NAME` sets the name in the apps, emails and reports; the default is
Twinebrook. The texts that mention the Twinebrook team or the Twinebrook app are
fixed.
