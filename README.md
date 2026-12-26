<img src="WebExtension/icons/icon-128.png" alt="" width="80" height="80">

# VenueRank Lens for Safari, Chrome, Edge, and Tampermonkey

[![CI](https://github.com/qirunzeng/VenueRank-Lens/actions/workflows/ci.yml/badge.svg)](https://github.com/qirunzeng/VenueRank-Lens/actions/workflows/ci.yml)
[![GitHub stars](https://img.shields.io/github/stars/qirunzeng/VenueRank-Lens?style=social)](https://github.com/qirunzeng/VenueRank-Lens/stargazers)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

VenueRank Lens is a browser extension by [Qirun Zeng](https://github.com/qirunzeng). Choose when to see publication details as you read. One installation includes all three modes.

| Mode | What you see |
| --- | --- |
| **Rankings** (default) | CCF 2026, ICORE 2026 and TH-CPL 2019 badges on Google Scholar, ACM Digital Library, IEEE Xplore and DBLP |
| **Blind** | Titles and available abstracts first. Reveal authors, affiliations, venue, available ranks, year and citation information for one paper at a time. Also works on arXiv. |
| **Off** | The original page. Your local reading journal stays available. |

Use the toolbar to change the mode across supported pages. Choose **System**, **Light** or **Dark** in **Appearance** to set the look of the popup, badges, blind review and journal independently of the website. In Chrome, open the Extensions menu and pin VenueRank Lens to keep its icon on the toolbar. Tampermonkey offers the same choices in its script menu. When upgrading, allow access to the supported sites you plan to use and reload existing tabs.

![VenueRank Lens rankings and three-mode popup beside Jinhang Zuo’s Google Scholar publications](store-listing/assets/chrome-scholar-1280x800.png)

This example shows six of the twenty records checked on [Jinhang Zuo’s public Google Scholar profile](https://scholar.google.com/citations?user=W3YHD10AAAAJ&hl=en) on December 21, 2026. Citation counts and results will change.

### When a badge is missing

Open the paper details to check the full venue. Scholar often cuts off proceedings names. The extension checks the full name, known alternative names and compatible abbreviations against the bundled catalogs. Where only a distinctive prefix remains, the details flag the shortened citation. Conflicting prefixes, unsupported tracks and preprints can remain unlabeled. The extension does not send your paper list to a lookup service.

## Blind reading and follow-ups

1. Choose **Blind** and select **Review** on a Google Scholar profile or **Blind review** beside a paper title on other pages. Rate the idea from 1 to 5. Optionally add a note, a field and an independent AI score you obtained yourself.
2. **Save & reveal** records the rating and shows the source for this paper. **Reveal without saving** skips the journal. **Hide again** restores the mask.
3. Select **Revisit** right after saving or anytime in **Reading journal**. You can update your follow-up and note whether the work influenced your research. Your first rating and notes stay unchanged. The journal also lets you search, delete or export reviews as JSON.
4. Compare your initial and follow-up scores by field or available ranking. An optional prompt helps you ask an AI tool for cross-field reading ideas. You choose whether to copy it. There are no automatic AI calls or scheduled notifications.

![Blind review with an illustrative sample paper](store-listing/assets/02-review.png)

Masking covers identifiable fields, with no editing of PDFs or article text. Site layouts, links, addresses, identifiers, page titles, abstracts, acknowledgments and references may still disclose clues. The tool cannot ensure anonymity. For journal entries, a supported article URL identifies the paper when possible. Otherwise the site and normalized title are used. Different versions of one paper may have separate entries, and equal titles on a site without stable links may share an entry. Use one edition per browser profile. The extension and userscript store their journals separately. Export before uninstalling.

**中文使用指南**　只需安装一次。插件默认「显示等级」。在 Chrome 的扩展程序菜单里点击图钉即可让插件常驻工具栏。外观可选「跟随系统」「浅色」「深色」。切换到「盲读」后，在 Google Scholar 作者页点击论文右侧的「初评」，其他页面点击「盲读初评」。你可以先记录判断再揭晓出处和可用的等级，也可以直接揭晓，不留记录。保存后可立即回访，或随时在「阅读日志」查看、更新回访，初评和原笔记会保留。日志支持搜索、按领域和等级比较、导出及删除。「关闭」会恢复网页，仍可查看本机阅读日志。arXiv 仅支持盲读。

If VenueRank Lens saves you time, consider [starring the repository](https://github.com/qirunzeng/VenueRank-Lens) so more researchers can find it.

## Clean implementation

This repository has an independent Git history and does not contain source code, styles, images, tests, build files, or ranking tables copied from the historical CCFrank extension. The implementation uses browser and Safari extension platform APIs.

The ranking facts are extracted from the official 72-page CCF seventh-edition PDF, the official ICORE 2026 CSV export, and the official 17-page TH-CPL document approved by the Tsinghua University Computer Science Degree Evaluation Subcommittee on August 13, 2019. The source organizations remain authoritative for their respective catalogs; the extension is not affiliated with or endorsed by them.

ICORE 2026 ranks conferences only. Accordingly, VenueRank Lens never displays a CORE badge for a journal. The visible `CORE` badge is a compact label for data from the official ICORE 2026 conference ranking.

TH-CPL ranks both conferences and journals as A or B. Select a badge or press Enter or Space to see the ranking edition (including TH-CPL 2019), publication type and full venue name.

VenueRank Lens checks venue names, abbreviations and available publication links against all three catalogs. If several venues share a name, a neutral **Check venue** badge lets you compare candidates. A partial name may be left unlabeled if there is too little evidence.

When the page identifies a secondary track such as Findings, short papers, demos or companion proceedings, the extension suppresses the main conference rank. A workshop with its own catalog entry can still match by name. Pages sometimes omit track information, so a venue badge alone cannot verify an individual paper's track.

Supported pages include Google Scholar search results and author publications, ACM Digital Library and IEEE Xplore results and article details, and DBLP citation records. Ranking hosts are `scholar.google.com`, `dl.acm.org`, `ieeexplore.ieee.org`, `dblp.org`, and `dblp.uni-trier.de`. Blind reading also covers `arxiv.org` and `www.arxiv.org`. In Rankings mode, the popup reports visible publication records checked, matched and needing review. Repeated fields within a record count once. The popup and badge controls use Chinese or English based on the browser language.

## Install

### Chrome

Install [VenueRank Lens from the Chrome Web Store](https://chromewebstore.google.com/detail/venuerank-lens/gnkaofeegcepjgadcdpajhfeopdcjgnl) for one-click installation and automatic updates.

### Edge

Download the Edge ZIP from [GitHub Releases](https://github.com/qirunzeng/VenueRank-Lens/releases). Store releases are prepared from the same Manifest V3 package.

### Local Chrome or Edge testing

For local testing, extract the matching ZIP, open `chrome://extensions` or `edge://extensions`, enable Developer mode, choose **Load unpacked**, and select the extracted directory.

### Tampermonkey

Install Tampermonkey, then use the public [VenueRank Lens page on Greasy Fork](https://greasyfork.org/en/scripts/595904-venuerank-lens) for one-click installation and automatic updates.

The [raw userscript on GitHub](https://raw.githubusercontent.com/qirunzeng/VenueRank-Lens/main/dist/ccf-lens.user.js) remains available as a direct-install fallback. The legacy filename is retained so existing direct installations can continue updating.

### Safari

Safari currently requires a local Xcode build and signing team. See the instructions below.

## Build Safari

Requirements:

- macOS 13 or newer
- Full Xcode installation
- An Apple ID configured in Xcode for local signing

Run:

```bash
open "Safari/VenueRank Lens.xcodeproj"
```

The checked-in project selects Team ID `TC3755P2NZ` (Qirun Zeng Personal Team) for automatic signing. Other developers must select their own team for both targets. Run the `VenueRank Lens` scheme, then enable the extension in Safari Settings > Extensions.

XcodeGen is only required after editing `Safari/project.yml`:

```bash
cd Safari
xcodegen generate
```

### Synced-folder signing failure

Some file-provider-backed `Documents` folders add Finder metadata to newly created app bundles. If signing fails with `resource fork, Finder information, or similar detritus not allowed`, build with Derived Data outside the synced folder:

```bash
DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer \
  xcodebuild -project "Safari/VenueRank Lens.xcodeproj" \
  -scheme "VenueRank Lens" -configuration Debug \
  -destination "platform=macOS,arch=arm64" \
  -derivedDataPath /private/tmp/ccf-lens-derived \
  DEVELOPMENT_TEAM=TC3755P2NZ CODE_SIGN_STYLE=Automatic \
  -allowProvisioningUpdates build
```

## Verify

The master artwork is [brand/icon.svg](brand/icon.svg). After changing it, run `node brand/render-icons.cjs` with Sharp 0.35.6 and rebuild the distributions to update the browser, embedded interface, Safari and userscript icons together.

```bash
python3 -m unittest discover -s tests
node --test tests/*.test.mjs
python3 tools/build_distributions.py
node --check dist/ccf-lens.user.js
```

Set `VENUE_RANK_CHROME` to a Chromium headless shell for offline site fixtures. For the packaged interaction tests, build first, install Playwright with its headless shell and set `BLIND_UI_TEST=1`. Use `BLIND_HEADLESS_SHELL` to select a local shell explicitly. These tests use temporary profiles, sample papers and test storage.

The distribution builder produces separate Chrome and Edge store ZIPs plus a self-contained Tampermonkey userscript in `dist/`.

To compare Scholar coverage, put one venue field per line in a local UTF-8 file. Omit titles, names and profile links. Run `node tools/audit_scholar.mjs venues.txt`, or add `--baseline path/to/previous/content.js` for a trusted prior matcher. Both versions use the current catalogs. The report counts changes in labeling and groups common misses. A higher count alone cannot establish that a label is correct.

Store descriptions, permission justifications, and privacy declarations are maintained in [`store-listing/listing.md`](./store-listing/listing.md). See [`PRIVACY.md`](./PRIVACY.md) for the public privacy policy.

## Refresh official data

To refresh the CCF catalog, download the official PDF from the URL in `tools/extract_ccf_pdf.py`, then run:

```bash
python3 tools/extract_ccf_pdf.py path/to/official.pdf \
  --json WebExtension/catalog.json \
  --javascript WebExtension/catalog.js
```

To refresh the ICORE catalog, download the official ICORE 2026 conference export and run:

```bash
curl -L 'https://portal.core.edu.au/conf-ranks/?search=&by=all&source=ICORE2026&do=Export' \
  -o /tmp/icore-2026.csv
python3 tools/extract_core_csv.py /tmp/icore-2026.csv \
  --json WebExtension/core_catalog.json \
  --javascript WebExtension/core_catalog.js
```

To refresh the TH-CPL catalog from the official document, run:

```bash
curl -L 'https://numbda.cs.tsinghua.edu.cn/~yuwj/TH-CPL.pdf' \
  -o /tmp/TH-CPL.pdf
python3 tools/extract_th_cpl_pdf.py /tmp/TH-CPL.pdf \
  --json WebExtension/th_catalog.json \
  --javascript WebExtension/th_catalog.js
```

## License

The original implementation and artwork in this repository are licensed under the [MIT License](./LICENSE), copyright 2026 qirunzeng.

The CCF, ICORE, and TH-CPL catalogs are external factual sources published by their respective organizations. The MIT license does not claim ownership of, or relicense, any source publication. Those organizations remain the authoritative sources for ranking data.
