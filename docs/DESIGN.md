# CompFlow design principles

Based on [landmarkgroup.com](https://www.landmarkgroup.com/), as published on 2026-12-26. The values marked "site" were measured on the home page. This is our reading of a public website, not an official brand guide. If the group has brand guidelines, they take priority.

## Principles
1. **White space first.** In light mode the page is white; cards are set apart by a hairline and a soft shadow.
2. **Blue informs, gold acts.** Blue marks headings, figures, selection and data. Gold marks the main action on a page and where you are now. Use one gold button per page; repeated actions, such as Approve in a list or Save in a settings card, are blue.
3. **Light headings, blue emphasis.** Headings are large and light. When a heading has a lead-in, the lead-in is grey and the part that matters is blue: "Worksheet – **Yousef Al Khalifa**".
4. **Let figures speak.** Key numbers are large, blue and light, in one strip separated by thin lines.
5. **Soft shapes.** Pill buttons, 12px tabs, 16px cards.
6. **Pay data stays plain.** Tables, inputs and small print use the system font, with no decoration.

## Values
| Token in `web/style.css` | Light | Dark | From |
|---|---|---|---|
| `--pri` headings, links, selection | `#034EA2` | `#82B4F0` | Site; dark is ours |
| `--gold` main action, current step | `#DAA900` | `#DAA900` | Site |
| `--gold-ink` text on gold | `#222222` | `#222222` | Ours, see below |
| `--bg` page | `#FFFFFF` | `#121416` | Site; dark is ours |
| `--card` | `#FFFFFF` | `#1C1F23` | Site; dark is ours |
| `--ink` text | `#222222` | `#F0F0F0` | Site; dark is ours |
| `--mute` secondary text | `#5F5F5F` | `#B0B4BA` | Darker than the site's `#717171` |
| `--lift` card edge and shadow | `#E8E8E8` hairline, `0 4px 15px` 5% black | 25% black | Shadow from the site; hairline and dark are ours |

Status colours (green, orange, red) are ours and always come with an icon or a word. Orange is used for warnings so it is not confused with gold.

## Type
| Use | Font |
|---|---|
| Headings, menu, buttons, headline figures | Raleway, 300–700 |
| Tables, inputs, labels, body text | System font |
| Arabic | System font, because Raleway has no Arabic letters |

Raleway is served from `web/fonts/` under the SIL Open Font License, so the app makes no outside requests. Menu items and buttons are uppercase, as on the site.

## Phones (up to 640 px)
- **Bottom menu:** the first four pages plus More. User, language and theme are behind the options button in the header.
- **Tables become cards.** `stackTables()` in `web/ui.js` copies each column heading to its cell, so a new table works without extra code.
- **The worksheet keeps the remaining budget and Submit in view**, above the menu.
- **Dialogs** rise from the bottom at full width. Touch targets are at least 44 px high.

## Where we differ from the site, and why
- **Dark text on gold.** White on this gold has a contrast of 2.2:1; accessibility rules (WCAG AA) need 4.5:1. Dark text gives about 7:1.
- **Slightly darker grey text**, so small text stays readable on grey labels and highlighted rows.
- **No Raleway in pay tables.** Its digits have different widths, so columns of figures would not line up.
- **Dark mode**, which the site does not have. The Light / Dark switch in the header marks the active mode and is remembered in that browser. Everyone starts in light mode, whatever their device setting.
- **No Landmark Group logo.** The app keeps its own mark in the group's colours. Add the official logo only with approval from the brand owner.
