# A company’s story

One page that turns a made-up company’s official filings into a story a business owner can follow in a minute. Built as FileSure’s take-home project.

## Run it

There is no build step and nothing to install.

```sh
npm start   # serves the folder
npm test    # checks the rules in story.js
```

## Files

| File | What it does |
| --- | --- |
| `data/filings.json` | The filings, as downloaded (only the spacing differs) |
| `story.js` | Reads the filings, finds the problems, writes the story. No page code |
| `format.js` | Rupees, dates and lists in plain words |
| `app.js` | Draws the page |
| `samples.js` | The empty, broken, messy and very long examples |
| `test/` | Tests for the figures and for each problem |

## Problems found in the data

1. 2023-24 is marked lakhs, but the figures only make sense in crores. Read as crores and hatched in the chart.
2. There are no accounts for 2020-21. Left blank, not estimated.
3. 2021-22 was filed twice. The revised version is used.
4. The loan is repaid (June 2019) before it is registered (January 2020). Shown as repaid, with no date.
5. The first year is not a full year.
6. Annual returns are missing for six years.
7. The 2019-20 accounts are dated January 2021, and out of step with their filing number.
8. Accounts are in rupees, lakhs and crores.
9. S1081 is listed twice.
10. One date is written day first.
11. The list is not in date order.

These come from general rules, not from this company’s name or numbers, so another file in the same format works too.

## Known limits

- Wrong units are corrected, even several in a row, when there are good years on both sides. At the start or end of the history they are flagged and left as filed.
- If most years are in the wrong unit, the data alone cannot show which side is right.

## Two extras

- **Our reading / Raw filings:** a switch on the chart. The raw view adds up the rows as they stand, so you can see which years come out wrong and by how much.
- **Copy the document list:** the papers that would settle the open notes, ready to send to the company.

## Try the edge cases

Add one of these to the address: `?sample=empty`, `?sample=broken`, `?sample=messy`, `?sample=long`.

## Font

The font is Geist, under the licence in `fonts/`.
