# Max Schmeling WordPress theme

A custom classic WordPress theme for [maxschmeling.com](https://maxschmeling.com/), designed for a simple personal homepage and an editorial, technical blog.

## Setup

1. Deploy this repository to Pressable.
2. In WordPress, open **Appearance → Themes** and activate **Max Schmeling**.
3. Under **Settings → Reading**, select the `Home` page as the homepage and `Blog` as the posts page.
4. Under **Appearance → Menus**, assign menus to the Primary and Footer locations. If no primary menu is assigned, the theme provides a Blog / Projects / About fallback.

The homepage automatically displays the three latest posts. Any content added to the selected `Home` page appears below the built-in homepage sections.

## The whiteboard homepage

`front-page.php` is one big whiteboard. On wide screens, `assets/js/board.js` lays its sections ("frames") out on a single canvas. It draws them in hand-drawn marker strokes as you scroll, moves a camera from frame to frame, and ends by zooming out to the whole board. A chapter bar at the bottom jumps between frames or plays the whole drawing.

The moving board needs a window of at least 900×640. The same markup reads as a normal stacked page:

- On phones and smaller windows, each frame draws itself as it scrolls into view.
- With reduced motion turned on, everything appears at once.
- When a visitor picks **Plain page** in the chapter bar, the stacked page is used. The choice is remembered in the browser, and the page offers a way back to the whiteboard.
- Without JavaScript, or if the script fails to load, it is a plain page.

Content lives in the template and in two filterable lists in `functions.php`:

- `maxschmeling_board_projects`: the project cards. Each card has a `name` and `url` (both required), plus optional `status`, `description`, `doodle` and `ink`.
- `maxschmeling_board_topics`: the mind-map topics, keyed by slug, each with a `label`, `note`, `doodle` and `ink`. The board layout places the six default slugs around the centre, so replace topics rather than adding more.

The drawing is controlled with `data-*` attributes (`data-title`, `data-write`, `data-doodle`, `data-deco`, `data-link`, `data-pop`, `data-ink`), documented at the top of `front-page.php`. Placing a frame on the board uses `data-x` and `data-y`, in board pixels. The fonts, Patrick Hand and Permanent Marker, are served from `assets/fonts` on the homepage only. Their licences are in the same folder: SIL Open Font License for Patrick Hand, Apache 2.0 for Permanent Marker.

The theme also provides a branded favicon automatically. If a Site Icon is later configured under **Settings → General**, WordPress uses that icon instead.

## Supported templates

- Front page
- Blog index
- Single posts and pages
- Category, tag, author, and date archives
- Search results
- Comments
- 404 page
