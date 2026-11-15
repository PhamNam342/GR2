# Admin Web typography

This file is the typography reference for `apps/admin-web`. Use **Inter** for all interface text and keep new screens, components, and landing page updates on this scale.

## Type scale

Sizes are written as `font size / line height` in pixels.

| Token           |    Size | Weight | Intended use                                     |
| --------------- | ------: | -----: | ------------------------------------------------ |
| Display/Large   | 48 / 56 |    700 | Main page hero title                             |
| Heading/H1      | 30 / 38 |    700 | Main section headings                            |
| Heading/H2      | 22 / 30 |    700 | Feature and card headings                        |
| Heading/H3      | 17 / 24 |    700 | Small card and step headings                     |
| Body/Large      | 18 / 28 |    400 | Introductory or prominent paragraphs             |
| Body/Medium     | 15 / 22 |    400 | Supporting paragraphs and long descriptions      |
| Body/Default    | 14 / 22 |    400 | Standard interface copy                          |
| Body/Strong     | 14 / 22 |    600 | Emphasized body copy and table values            |
| Label/Default   | 13 / 18 |    500 | Navigation, field labels, and compact controls   |
| Caption/Default | 12 / 16 |    500 | Metadata, helper text, and compact status labels |
| Button/Default  | 14 / 20 |    600 | Standard buttons                                 |
| Button/Large    | 16 / 24 |    600 | Prominent call-to-action buttons                 |

## Usage

- Use the semantic classes and CSS custom properties defined in `src/index.css`; avoid adding arbitrary font sizes in page styles.
- Use the Inter family for headings and body text. Use weight to express hierarchy instead of changing the size for small labels.
- On narrow screens, Display/Large may reduce to 36 / 44 to preserve the layout. Keep the other roles on the same scale.
- Icon glyphs and decorative lettering are exempt from the type scale.
- If a new text role is needed, map it to the closest token and update this file and the CSS tokens together.
