import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const context = vm.createContext({
  console,
  location: { hostname: "example.test" },
  document: {
    documentElement: {},
    querySelectorAll: () => []
  },
  MutationObserver: class {
    observe() {}
  },
  requestAnimationFrame: (callback) => callback(),
  __CCF_LENS_TEST__: true
});

for (const file of [
  "WebExtension/catalog.js",
  "WebExtension/core_catalog.js",
  "WebExtension/th_catalog.js",
  "WebExtension/content.js"
]) {
  vm.runInContext(await readFile(new URL(file, root), "utf8"), context, { filename: file });
}

const api = context.__CCF_LENS_API__;
const venueSummary = (matches) => [...matches]
  .map((entry) => [entry.abbreviation, entry.rank]);

test("matches official full names", () => {
  const matches = api.findMatches("IEEE Transactions on Pattern Analysis and Machine Intelligence");
  assert.deepEqual([...new Set(matches.map((entry) => entry.rank))], ["A"]);
});

test("matches abbreviations with a year suffix", () => {
  const matches = api.findMatches("Conference on Neural Information Processing Systems (NeurIPS 2026)");
  assert.deepEqual([...new Set(matches.map((entry) => entry.rank))], ["A"]);
});

test("preserves cross-list ambiguity instead of overwriting it", () => {
  const matches = api.findMatches("Computational Visual Media");
  assert.deepEqual([...new Set(matches.map((entry) => entry.rank))].sort(), ["B", "C"]);
});

test("does not label unrelated venues", () => {
  assert.equal(api.findMatches("Imaginary Symposium on Nothing").length, 0);
});

test("matches official ICORE conference names", () => {
  const matches = api.findCoreMatches("IEEE International Conference on Computer Vision");
  assert.deepEqual(venueSummary(matches), [["ICCV", "A*"]]);
});

test("matches ICORE venues on Google Scholar", () => {
  const matches = api.findCoreScholarMatches(
    "2025 IEEE/CVF International Conference on Computer Vision (ICCV), 273-283"
  );
  assert.deepEqual(venueSummary(matches), [["ICCV", "A*"]]);
});

test("returns both ranking systems without conflating them", () => {
  const rankings = api.findRankings("ICCV 2026", true);
  assert.deepEqual(venueSummary(rankings.ccf), [["ICCV", "A"]]);
  assert.deepEqual(venueSummary(rankings.core), [["ICCV", "A*"]]);
  assert.deepEqual(venueSummary(rankings.th), [["ICCV", "A"]]);
});

test("matches TH-CPL conference names on Google Scholar", () => {
  const matches = api.findThScholarMatches(
    "2025 IEEE/CVF International Conference on Computer Vision (ICCV), 273-283"
  );
  assert.deepEqual(venueSummary(matches), [["ICCV", "A"]]);
});

test("matches TH-CPL journals on Google Scholar", () => {
  const matches = api.findThScholarMatches(
    "IEEE Transactions on Pattern Analysis and Machine Intelligence 47 (1), 1-20"
  );
  assert.deepEqual(venueSummary(matches), [["TPAMI", "A"]]);
});

test("matches TH-CPL SIGKDD through Scholar's KDD shorthand", () => {
  assert.deepEqual(venueSummary(api.findThScholarMatches("KDD'2026")), [["SIGKDD", "A"]]);
});

test("maps POMACS papers to the SIGMETRICS conference rankings", () => {
  const venue = "Proceedings of the ACM on Measurement and Analysis of Computing Systems 5 (1), 1-24";
  assert.deepEqual(venueSummary(api.findScholarMatches(venue)), [["SIG- METRICS", "B"]]);
  assert.deepEqual(venueSummary(api.findCoreScholarMatches(venue)), [["SIGMETRICS", "A*"]]);
  assert.deepEqual(venueSummary(api.findThScholarMatches(venue)), [["SIGMETRICS", "A"]]);
});

test("matches every official TH-CPL full name", () => {
  for (const entry of context.THCPLLensCatalog.entries) {
    const matches = api.findThMatches(entry.name);
    assert.ok(
      matches.some((match) => match.name === entry.name && match.rank === entry.rank),
      `missing ${entry.kind} ${entry.rank}: ${entry.name}`
    );
  }
});

test("does not invent an ICORE label for a journal", () => {
  assert.equal(
    api.findCoreScholarMatches(
      "IEEE Transactions on Pattern Analysis and Machine Intelligence 47 (1), 1-20"
    ).length,
    0
  );
});

test("extracts a uniquely truncated Google Scholar venue", () => {
  const matches = api.findScholarMatches(
    "G Zhao, M Pietikainen - IEEE transactions on pattern analysis …, 2007 - ieeexplore.ieee.org"
  );
  assert.deepEqual([...new Set(matches.map((entry) => entry.rank))], ["A"]);
});

test("preserves Google Scholar cross-list ambiguity for an exact venue", () => {
  const matches = api.findScholarMatches(
    "A Author - Computational Visual Media, 2024 - Springer"
  );
  assert.deepEqual([...new Set(matches.map((entry) => entry.rank))].sort(), ["B", "C"]);
});

test("does not guess an ambiguous truncated Google Scholar venue", () => {
  assert.equal(
    api.findScholarMatches("A Author - … on computer vision …, 2024 - example.org").length,
    0
  );
});

test("recognizes Google Scholar's KDD shorthand for SIGKDD", () => {
  const matches = api.findScholarMatches("KDD'2026");
  assert.deepEqual([...new Set(matches.map((entry) => entry.rank))], ["A"]);
});

const scholarProfileCases = [
  ["CVPR 2026 (Highlight)", "CVPR", "A"],
  ["ACM CIKM(Long Paper)", "CIKM", "B"],
  ["ICLR (Spotlight) 2025", "ICLR", "A"],
  ["2022 IEEE International Conference on Data Mining (ICDM), 1335-1340", "ICDM", "B"],
  ["IEEE Transactions on Neural Networks and Learning Systems 35 (12), 17398-17410", "TNNLS", "B"],
  ["Proceedings of the 30th ACM SIGKDD Conference on Knowledge Discovery and …", "SIGKDD", "A"],
  ["2025 IEEE/CVF International Conference on Computer Vision (ICCV), 273-283", "ICCV", "A"],
  ["2018 IEEE/CVF Conference on Computer Vision and Pattern Recognition, 2002-2011", "CVPR", "A"],
  ["Proceedings of the IEEE international conference on computer vision …", "ICCV", "A"],
  ["Advances in Neural Information Processing Systems 38, 164278-164339", "NeurIPS", "A"],
  ["Proceedings of the 31st ACM International Conference on Information …", "CIKM", "B"],
  ["Proceedings of the Twenty-Third International Symposium on Theory …", "MobiHoc", "B"],
  ["2023 20th Annual IEEE International Conference on Sensing, Communication …", "SECON", "B"],
  ["Asia-Pacific Workshop on Networking, 2025", "APNet", "C"]
];

for (const [venue, abbreviation, rank] of scholarProfileCases) {
  test(`matches Google Scholar profile venue: ${abbreviation}`, () => {
    const matches = api.findScholarMatches(venue);
    assert.deepEqual(
      venueSummary(matches),
      [[abbreviation, rank]]
    );
  });
}

test("does not invent a CCF label for a non-catalog journal", () => {
  assert.equal(
    api.findScholarMatches("IEEE Transactions on Industrial Electronics 69 (5), 4999-5008").length,
    0
  );
});

test("does not label arXiv entries", () => {
  assert.equal(api.findScholarMatches("arXiv preprint arXiv:2503.04550").length, 0);
});

for (const venue of [
  "2021 55th Annual Conference on Information Sciences and Systems (CISS), 1-4",
  "ACM SIGMETRICS Performance Evaluation Review 52 (1), 31-33"
]) {
  test(`does not confuse a non-listed publication with a CCF venue: ${venue}`, () => {
    assert.equal(api.findScholarMatches(venue).length, 0);
    assert.equal(api.findCoreScholarMatches(venue).length, 0);
    assert.equal(api.findThScholarMatches(venue).length, 0);
  });
}

for (const venue of [
  "EMNLP'2026 Findings",
  "EMNLP 2026 Findings",
  "2017 IEEE conference on computer vision and pattern recognition workshops …",
  "2021 IEEE International Conference on Communications Workshops (ICC Workshops), 1-6",
  "Companion Proceedings of the ACM Web Conference 2023, 648-658"
]) {
  test(`does not rank a non-full conference track: ${venue}`, () => {
    assert.equal(api.findScholarMatches(venue).length, 0);
    assert.equal(api.findCoreScholarMatches(venue).length, 0);
    assert.equal(api.findThScholarMatches(venue).length, 0);
  });
}

for (const venue of [
  "2025 IEEE/CVF Conference on Computer Vision and Pattern Recognition Workshops (CVPR)",
  "Short Papers of the 2025 International Conference on Computer Vision (ICCV)",
  "Findings of ACL (ACL)",
  "EMNLP'2026 Findings",
  "Companion Proceedings of the ACM Web Conference 2023, 648-658",
  "Proceedings of Example Conference in cooperation with IEEE (CVPR)",
  "Proceedings of the International Conference on Computer Vision Systems"
]) {
  test(`does not infer a main conference from ${venue}`, () => {
    for (const scholar of [true, false]) {
      const { ccf, core, th } = api.findRankings(venue, scholar);
      // The last example may itself be in a catalog, but it isn't ICCV.
      if (venue.endsWith("Vision Systems")) {
        assert.ok([...ccf, ...core, ...th].every((entry) => entry.abbreviation !== "ICCV"));
      } else {
        assert.equal(ccf.length + core.length + th.length, 0);
      }
    }
  });
}

test("shares vetted venue names and volume/page cleanup across sites", () => {
  const cvpr = api.findRankings("2025 IEEE/CVF Conference on Computer Vision and Pattern Recognition, 10–20");
  assert.deepEqual(venueSummary(cvpr.ccf), [["CVPR", "A"]]);
  assert.deepEqual(venueSummary(cvpr.core), [["CVPR", "A*"]]);
  assert.deepEqual(venueSummary(cvpr.th), [["CVPR", "A"]]);

  const jair = api.findRankings("Journal of Artificial Intelligence Research 88 (2), 100–120");
  assert.deepEqual(venueSummary(jair.ccf), [["JAIR", "B"]]);
  assert.equal(jair.core.length, 0);
  assert.deepEqual(venueSummary(jair.th), [["JAIR", "B"]]);
});

test("preserves exact standalone workshops with bibliographic metadata", () => {
  assert.deepEqual(venueSummary(api.findMatches("Asia-Pacific Workshop on Networking (APNet), 2025, 1–12")), [["APNet", "C"]]);
});

test("uses the official CCF CVPR name in ranking details", () => {
  const name = "IEEE/CVF Computer Vision and Pattern Recognition Conference";
  const matches = api.findMatches("CVPR");
  assert.deepEqual(Array.from(matches, (entry) => entry.name), [name]);
  assert.deepEqual(venueSummary(api.findMatches(name)), [["CVPR", "A"]]);
});

const badges = (result) => [result.ccf, result.core, result.th]
  .map((entries) => [...new Set(entries.map(entry => entry.rank))].join("/"));

test("all catalog rows resolve by full name, primary code and conference proceedings title", () => {
  for (const [source, catalog] of [
    ["ccf", context.CCFLensCatalog], ["core", context.CORELensCatalog], ["th", context.THCPLLensCatalog]
  ]) {
    for (const entry of catalog.entries) {
      const inputs = [entry.name, entry.abbreviation.split(/[（(]/u)[0].trim()];
      if (entry.kind === "conference") inputs.push("Proceedings of the 42nd " + entry.name);
      for (const input of inputs.filter(Boolean)) {
        const result = api.findRankings(input, input.startsWith("Proceedings of the 42nd"));
        assert.ok(result[source].includes(entry), source + " missing " + input);
        if (!result.ambiguous) {
          for (const group of [result.ccf, result.core, result.th]) {
            assert.ok(group.every(e => e.kind === entry.kind), "mixed types for " + input);
            assert.ok(new Set(group.map(e => e.rank)).size <= 1, "mixed ranks for " + input);
            assert.ok(new Set(group.map(e => e.name)).size <= 1, "mixed venues for " + input);
          }
        }
      }
    }
  }
});

test("Scholar profile variants and two-part citations resolve the same three rankings", () => {
  for (const input of [
    "Computer Vision and Pattern Recognition (CVPR), 2016",
    "Neural Information Processing Systems (NeurIPS), 2015",
    "A Author - ICML, 2025",
    "Proceedings of the 42nd International Conference on Machine Learning",
    "Proceedings of the AAAI Conference on Artificial Intelligence",
    "SIGKDD", "KDD", "KDD’24"
  ]) {
    const result = api.findRankings(input, true);
    assert.equal(result.ambiguous, false, input);
    assert.deepEqual(badges(result), ["A", "A*", "A"], input);
  }
});

test("COLT resolves Scholar and PMLR editions to the same three catalog entries", () => {
  for (const input of [
    "The Thirty Eighth Annual Conference on Learning Theory, 2025",
    "Proceedings of Thirty Eighth Conference on Learning Theory",
    "Proceedings of the Thirty-Eighth Annual Conference on Learning Theory (COLT 2025), 4511–4564",
    "P Peng, H Xu - The 38th Annual Conference on Learning Theory, 2025 - proceedings.mlr.press",
    "38th Conference on Learning Theory (COLT), 2025",
    "The Fortieth Annual Conference on Learning Theory",
    "Proceedings of the Thirteenth Annual Conference on Computational Learning Theory (COLT 2000)",
    "Conference on Computational Learning Theory"
  ]) {
    const result = api.findRankings(input, true);
    assert.equal(result.ambiguous, false, input);
    assert.deepEqual(venueSummary(result.ccf), [["COLT", "B"]], input);
    assert.deepEqual(venueSummary(result.core), [["COLT", "A*"]], input);
    assert.deepEqual(venueSummary(result.th), [["COLT", "A"]], input);
  }
});

test("an edition number cannot turn a different venue or a secondary track into COLT", () => {
  for (const input of [
    "The Thirty Eighth Annual Conference on Learning Theory Workshops, 2025",
    "The 38th Annual Conference on Learning Theory, 2025, Short Papers",
    "The 38th Annual Conference on Learning Theory (ALT)",
    "Proceedings of the Thirty-Eighth Workshop on Learning Theory (COLT)",
    "The Thirty Eighth Annual Conference on Learning Theory and Practice",
    "The Thirty Eighth Annual Conference on Learning Theory in Education (COLT)",
    "Proceedings of Machine Learning Research 291, 4511-4564",
    "arXiv preprint arXiv:2607.18846"
  ]) assert.deepEqual(badges(api.findRankings(input, true)), ["", "", ""], input);
  const alt = api.findRankings("The Thirty-Eighth International Conference on Algorithmic Learning Theory", true);
  assert.deepEqual(venueSummary(alt.ccf), [["ALT", "C"]]);
});

test("INFOCOM branded proceedings require the complete title and no secondary track", () => {
  for (const input of [
    "IEEE INFOCOM 2020-IEEE Conference on Computer Communications, 2194-2203, 2020",
    "IEEE INFOCOM 2026 – IEEE Conference on Computer Communications, 1-10, 2026",
    "J Li, C Wang - IEEE INFOCOM 2023-IEEE Conference on Computer Communications, 2023 - ieee.org"
  ]) assert.deepEqual(badges(api.findRankings(input, true)), ["A", "A*", "A"], input);
  for (const input of [
    "IEEE INFOCOM 2026-IEEE Conference on Computer Communications Workshops, 1-10, 2026",
    "IEEE INFOCOM 2020-IEEE Conference on Artificial Intelligence, 2020"
  ]) assert.deepEqual(badges(api.findRankings(input, true)), ["", "", ""], input);
});

test("Scholar proceedings variants agree with the corresponding catalog venue", () => {
  for (const [text, code] of [
    ["The Thirty Seventh Annual Conference on Learning Theory, 1200-1222, 2024", "COLT"],
    ["Proceedings of the 1997 ACM SIGMOD international conference on Management of …, 1997", "SIGMOD"],
    ["Proceedings of the 38th annual ACM SIGPLAN-SIGACT symposium on Principles of …, 2011", "POPL"],
    ["Proceedings of the 16th ACM SIGPLAN international conference on Functional …, 2011", "ICFP"],
    ["IEEE 65th Annual Symposium on Foundations of Computer Science (FOCS), 3-5", "FOCS"],
    ["Annual ACM-SIAM Symposium on Discrete Algorithms (SODA)", "SODA"],
    ["ACM SIGOPS 28th Symposium on Operating Systems Principles …, 2021", "SOSP"],
    ["31st USENIX Security Symposium (USENIX Security 22)", "USENIX Security"],
    ["11th USENIX Symposium on Operating Systems Design and Implementation (OSDI …, 2014", "OSDI"],
    ["8th USENIX Symposium on Networked Systems Design and Implementation (NSDI 11), 2011", "NSDI"],
    ["14th USENIX Conference on File and Storage Technologies (FAST 16), 181-195, 2016", "FAST"],
    ["2021 IEEE/ACM 43rd International Conference on Software Engineering (ICSE …, 2021", "ICSE"],
    ["IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPR) …, 2022", "CVPR"],
    ["SIGIR 2020: 43rd international ACM SIGIR conference on Research and …, 2020", "SIGIR"],
    ["ECIR 2011: 33rd European Conference on Information Retrieval, 362-367, 2011", "ECIR"],
    ["ICML 2014: International Conference on Machine Learning, 2014", "ICML"],
    ["ACM SIGGRAPH 2008 papers, 1-10, 2008", "SIGGRAPH"],
    ["Robotics: Science and Systems (RSS), 2022", "RSS"],
    ["Proceedings of the 8th Asia-Pacific Workshop on Networking (APNet), 2025, 1–12", "APNet"],
    ["Theoretical Computer Science 361 (2-3), 172-187, 2006", "TCS"],
    ["The Journal of Machine Learning Research 11, 2449-2472", "JMLR"],
    ["Proceedings of the ACM on Programming Languages 8 (OOPSLA2), 1249-1278, 2024", "PACM PL"]
  ]) {
    const actual = api.findRankings(text, true);
    const expected = api.findRankings(code);
    assert.equal(actual.ambiguous, false, text);
    assert.ok(actual.ccf.length + actual.core.length + actual.th.length, text);
    for (const source of ["ccf", "core", "th"]) {
      assert.deepEqual(venueSummary(actual[source]), venueSummary(expected[source]), text);
    }
  }
});

test("edition after the sponsor still resolves the full conference name across catalogs", () => {
  for (const [source, catalog] of [
    ["ccf", context.CCFLensCatalog], ["core", context.CORELensCatalog], ["th", context.THCPLLensCatalog]
  ]) {
    for (const entry of catalog.entries) {
      if (entry.kind !== "conference" || !/^(?:IEEE|ACM) /u.test(entry.name)) continue;
      const text = entry.name.replace(" ", " 32nd ") + ", 2024";
      assert.ok(api.findRankings(text, true)[source].includes(entry), text);
    }
  }
});

test("unify USENIX ATC spellings without assigning an event to a bare publisher", () => {
  for (const text of ["USENIX ATC", "USENIX ATC, General Track, 1-14, 2006",
    "2018 USENIX Annual Technical Conference (USENIX ATC 18), 57-70, 2018"]) {
    const r = api.findRankings(text, true);
    assert.ok(!r.ambiguous && r.ccf.length === 1 && r.core.length === 1 && r.th.length === 1);
    assert.equal(r.th[0].abbreviation, "USENIX ATC");
  }
});

test("conflicting evidence, unsafe prefixes, and other tracks cannot supply a main rank", () => {
  for (const text of [
    "USENIX, 249-264, 1995", "Image 2 (3), 9, 2011", "ACL 2, 43-45, 2025",
    "IEEE/CVF Conference on Computer Vision and Pattern Recognition (ICCV …, 2025",
    "ICML 2014: International Conference on Computer Vision, 2014",
    "WWW 2020: 43rd international ACM SIGIR conference on Research and …, 2020",
    "Proceedings 11th IEEE International Symposium on High Performance …, 2002",
    "2011 IEEE International Symposium on Parallel and Distributed Processing …, 2011",
    "International Conference on Software Engineering …, 2024",
    "COLT, 2025, Doctoral Consortium", "CVPR, 2024, Challenge Track", "ICLR, 2025, Tiny Papers",
    "ACM SIGCOMM Computer Communication Review 29 (4), 251-262, 1999",
    "Findings of the Association for Computational Linguistics: ACL 2024, 4998-5017, 2024",
    "ACM SIGGRAPH 2014 Courses, 1-21, 2014", "Proceedings of the VLDB Endowment 16 (3), 1-10, 2023"
  ]) assert.deepEqual(badges(api.findRankings(text,true)), ["", "", ""], text);
});

test("Scholar truncation inside bibliographic numbers requires an intact venue name", () => {
  for (const [input, expected] of [
    ["Proceedings of the ACM on Measurement and Analysis of Computing Systems 7 (3 …, 2023", ["B", "A*", "A"]],
    ["Proceedings of the AAAI Conference on Artificial Intelligence 40 (29), 24855 …, 2026", ["A", "A*", "A"]],
    ["Advances in Neural Information Processing Systems 36, 2024", ["A", "A*", "A"]],
    ["ACL 2, 2025", ["", "", ""]],
    ["AAAI 40 (29), 24855 …, 2026", ["", "", ""]],
    ["Advances in Neural Information Processing Systems Workshops 36, 2024", ["", "", ""]],
    ["Unknown Conference on Information Systems 7 (3 …, 2023", ["", "", ""]]
  ]) assert.deepEqual(badges(api.findRankings(input, true)), expected, input);
});

test("a truncated Scholar suffix needs a corroborating CVF main proceedings link", () => {
  const input = "K He - … vision and pattern recognition, 2016 - cv-foundation.org";
  assert.deepEqual(badges(api.findRankings(input, true)), ["", "", ""]);
  for (const href of [
    "https://www.cv-foundation.org/openaccess/content_cvpr_2016/html/He_Example.html",
    "https://openaccess.thecvf.com/content/CVPR2025/html/Example.html"
  ]) assert.deepEqual(badges(api.findRankings(input, true, { href })), ["A", "A*", "A"]);
  const href = "https://openaccess.thecvf.com/content/CVPR2025W/html/Example.html";
  assert.deepEqual(badges(api.findRankings(input, true, { href })), ["", "", ""]);
});

test("no guesses for conflicting cross-catalog prefixes, qualifiers or secondary tracks", () => {
  for (const input of [
    "A Author - Proceedings of the 32nd ACM International Conference on the …, 2024 - dl.acm.org",
    "A Author - International Conference on Mobile …, 2024 - example.org",
    "A Author - ICML - Workshops, 2025 - example.org",
    "A Author - Findings of the Association for Computational Linguistics - ACL, 2025 - example.org",
    "International Conference on Machine Learning, 2025, Short Papers",
    "IEEE/CVF Conference on Computer Vision and Pattern Recognition (CVPRW)",
    "IEEE/CVF Conference on Computer Vision and Pattern Recognition (ICCV)",
    "CHI EA '24: Extended Abstracts of the CHI Conference on Human Factors in Computing Systems",
    "ICML42", "IEEE", "ACL (2)", "ACL (2) 2025", "ACL (3) 2025"
  ]) assert.deepEqual(badges(api.findRankings(input, true)), ["", "", ""], input);
});

test("ACM CHI proceedings, full tracks and validated presentation types", () => {
  for (const input of [
    "CHI '24: Proceedings of the 2024 CHI Conference on Human Factors in Computing Systems",
    "Proceedings of the 2025 CHI Conference on Human Factors in Computing Systems",
    "ICLR (Poster) 2019", "ACL (1) 2025"
  ]) assert.deepEqual(badges(api.findRankings(input)), ["A", "A*", "A"], input);
  assert.deepEqual(badges(api.findRankings("ECCV (2) 2024")), ["B", "A*", "A"]);
  for (const href of ["https://dblp.org/db/conf/acl/acl2025-2.html", "/db/conf/acl/acl2025-short.html"]) {
    assert.deepEqual(badges(api.findRankings("ACL", false, { href })), ["", "", ""]);
  }
});

test("DBLP journal aliases and paths never acquire conference ranks", () => {
  for (const field of [
    "IEEE Trans. Pattern Anal. Mach. Intell.", "IEEE Trans. Image Process.",
    "Int. J. Comput. Vis.", "J. Mach. Learn. Res."
  ]) assert.deepEqual(badges(api.findRankings(field)), ["A", "", "A"], field);
  const href = "https://dblp.org/db/journals/pami/pami48.html#journals/pami/LinYHLCP26";
  assert.deepEqual(badges(api.findRankings("IEEE Trans. Pattern Anal. Mach. Intell. 48(7)", false, { href })),
    ["A", "", "A"]);
  assert.deepEqual(badges(api.findRankings("TSE", false, { href })), ["", "", ""]);
});

test("homonyms need review unless a DBLP path or a full name identifies the venue", () => {
  for (const code of ["WWW 2025", "FSE 2025", "Computational Visual Media", "TCC", "ASE"]) {
    assert.equal(api.findRankings(code).ambiguous, true, code);
  }
  for (const [short, path, expected] of [
    ["WWW", "conf/www", ["A", "A*", "A"]],
    ["WWW", "journals/www", ["B", "", ""]],
    ["FSE", "conf/fse", ["B", "B", "B"]],
    ["FSE", "conf/sigsoft", ["A", "A*", "A"]],
    ["Computational Visual Media", "journals/cvm", ["B", "", ""]],
    ["Computational Visual Media", "conf/cvm", ["C", "", ""]]
  ]) {
    const result = api.findRankings(short, false, { href: "https://dblp.org/db/" + path + "/index.html" });
    assert.equal(result.ambiguous, false);
    assert.deepEqual(badges(result), expected, path);
  }
  assert.equal(api.findRankings("ACM International Conference on the Foundations of Software Engineering").ambiguous, false);
});

test("publication evidence overrides short labels and complete Scholar names", () => {
  for (const [title, href] of [
    ["A Author - ACL, 2025 - aclanthology.org", "https://aclanthology.org/2025.acl-short.78/"],
    ["Annual Meeting of the Association for Computational Linguistics", "https://aclanthology.org/2025.findings-acl.10/"],
    ["CVPR, 2025", "https://openaccess.thecvf.com/content/CVPR2025W/html/Example.html"],
    ["ICCV", "https://openaccess.thecvf.com/content_ICCVW_2019/html/Example.html"],
    ["ICML", "https://dblp.org/db/journals/tse/tse48.html"],
    ["ISWC 2025", "https://dblp.org/db/conf/iswc/iswc2025.html"],
    ["A Author - ACL, 2025, Industry Track - aclanthology.org", ""],
    ["ICML, 2025, tutorial", ""], ["ICML, 2025, Student Abstracts", ""]
  ]) assert.deepEqual(badges(api.findRankings(title, true, { href })), ["", "", ""], title);
  assert.deepEqual(badges(api.findRankings("ISWC 2025", false,
    { href: "https://dblp.org/db/conf/semweb/semweb2025.html" })), ["B", "A", "B"]);
  assert.deepEqual(badges(api.findRankings("ACL", true,
    { href: "https://aclanthology.org/2025.acl-long.78/" })), ["A", "A*", "A"]);
});
