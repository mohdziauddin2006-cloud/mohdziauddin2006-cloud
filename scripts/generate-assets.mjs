#!/usr/bin/env node
/**
 * ULTRON // ROGUE CORE — HUD renderer
 *
 * One run rebuilds every generated surface from the public GitHub API:
 *   assets/stats.svg        telemetry
 *   assets/languages.svg    language loadout
 *   assets/heatmap.svg      contribution matrix
 *   assets/nodes/<repo>.svg one clickable card per public project
 *   assets/nodes/core.svg   compact CORE SYSTEM strip for this profile repo
 *   assets/data.json        raw snapshot + fingerprint
 *   README.md               everything between NODES:START and NODES:END
 *
 * Required env for a live refresh:
 *   GH_TOKEN  token with public read access
 *             (PROFILE_TOKEN / GITHUB_TOKEN are accepted as fallbacks)
 * Optional:
 *   GH_LOGIN  account login (defaults to mohdziauddin2006-cloud)
 *
 * Discovery: public, non-archived, non-fork repositories owned by GH_LOGIN.
 * Ordering: pinned first, then most recent push. Deleted, archived or newly
 * private repositories are removed from README.md and their orphaned SVG is
 * deleted from assets/nodes/.
 *
 * Data source order: GraphQL -> REST -> cached assets/data.json.
 */

import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ASSETS = path.join(ROOT, "assets");
const NODES_DIR = path.join(ASSETS, "nodes");
const DATA_FILE = path.join(ASSETS, "data.json");
const README_FILE = path.join(ROOT, "README.md");
const LOGIN = process.env.GH_LOGIN || "mohdziauddin2006-cloud";
const TOKEN =
  process.env.GH_TOKEN || process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN || "";
const GRAPHQL = "https://api.github.com/graphql";
const REST = "https://api.github.com";

const NODES_START = "<!-- NODES:START -->";
const NODES_END = "<!-- NODES:END -->";

const C = {
  void: "#050505",
  bg0: "#0B0B0E",
  bg1: "#08080A",
  panel: "#0B0B0E",
  border: "#26262F",
  borderSoft: "#1A1A22",
  grid: "#1A1A22",
  steel: "#8B97A5",
  silver: "#D7DEE8",
  white: "#EEF2F6",
  dim: "#5E6470",
  dim2: "#7C8794",
  red: "#E10600",
  redBright: "#FF2A1A",
  redDeep: "#7A0303",
  rose: "#E11D48",
};

const LANG_COLORS = {
  JavaScript: "#f1e05a",
  TypeScript: "#3178c6",
  Python: "#3572A5",
  "C++": "#f34b7d",
  C: "#8B97A5",
  "C#": "#178600",
  Java: "#b07219",
  Kotlin: "#A97BFF",
  HTML: "#e34c26",
  CSS: "#563d7c",
  SCSS: "#c6538c",
  Shell: "#89e051",
  Dart: "#00B4AB",
  Go: "#00ADD8",
  Rust: "#dea584",
  Swift: "#F05138",
  "Objective-C": "#438eff",
  PHP: "#4F5D95",
  Ruby: "#701516",
  CMake: "#DA3434",
  PowerShell: "#5B7FC7",
  Vue: "#41b883",
  Jupyter: "#DA5B0B",
};

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/* ------------------------------------------------------------------ */
/* Text + format helpers                                              */
/* ------------------------------------------------------------------ */

const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");

const cleanText = (value) =>
  String(value ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const fmtNum = (n) => Number(n || 0).toLocaleString("en-US");
const pad2 = (n) => String(n).padStart(2, "0");

function parseDate(iso) {
  return new Date(`${iso}T00:00:00Z`);
}

function formatSync(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "AWAITING SIGNAL";
  const date = `${d.getUTCFullYear()}.${pad2(d.getUTCMonth() + 1)}.${pad2(d.getUTCDate())}`;
  return `${date} / ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())} UTC`;
}

function formatPushed(iso) {
  if (!iso) return "UNKNOWN";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "UNKNOWN";
  return `${d.getUTCFullYear()}.${pad2(d.getUTCMonth() + 1)}.${pad2(d.getUTCDate())}`;
}

function formatBytes(bytes) {
  if (!bytes) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function percentLabel(pct) {
  if (pct > 0 && pct < 0.1) return "<0.1";
  return pct.toFixed(1);
}

function fitSize(n, sizes) {
  const len = String(n).length;
  if (len <= 3) return sizes[0];
  if (len === 4) return sizes[1];
  return sizes[2];
}

const NARROW = new Set(["i", "j", "l", "I", ".", ",", ":", ";", "'", "!", "|", "(", ")", "[", "]", "{", "}", "/", "\\", "`"]);
const WIDE = new Set(["m", "w", "M", "W", "@", "%", "&", "#", "G", "Q", "O", "D", "H", "N", "U", "R"]);

function glyph(ch) {
  if (ch === " ") return 0.29;
  if (NARROW.has(ch)) return 0.34;
  if (WIDE.has(ch)) return 0.86;
  if (ch >= "A" && ch <= "Z") return 0.7;
  if (ch >= "0" && ch <= "9") return 0.6;
  return 0.54;
}

/** Conservative text width estimate. Nothing is measured, everything is budgeted. */
function measure(text, size, { mono = false, bold = false, tracking = 0 } = {}) {
  const chars = [...String(text)];
  if (mono) return chars.length * (size * 0.6 + tracking);
  let width = 0;
  for (const ch of chars) width += glyph(ch) * size * (bold ? 1.1 : 1);
  return width + chars.length * tracking;
}

function truncate(text, size, maxWidth, opts = {}) {
  const source = String(text);
  if (measure(source, size, opts) <= maxWidth) return source;
  let out = "";
  for (const ch of [...source]) {
    if (measure(`${out}${ch}…`, size, opts) > maxWidth) break;
    out += ch;
  }
  return `${out.replace(/\s+$/, "")}…`;
}

function fitFontSize(text, sizes, maxWidth, opts = {}) {
  for (const size of sizes) {
    if (measure(text, size, opts) <= maxWidth) return size;
  }
  return sizes[sizes.length - 1];
}

/** Word-wrap to at most `maxLines`; the final line is truncated with an ellipsis. */
function wrapLines(text, size, maxWidth, maxLines, opts = {}) {
  const words = cleanText(text).split(" ").filter(Boolean);
  const lines = [];
  let index = 0;

  while (index < words.length && lines.length < maxLines) {
    let line = "";
    while (index < words.length) {
      const candidate = line ? `${line} ${words[index]}` : words[index];
      if (!line && measure(candidate, size, opts) > maxWidth) {
        line = truncate(words[index], size, maxWidth, opts);
        index += 1;
        break;
      }
      if (measure(candidate, size, opts) <= maxWidth) {
        line = candidate;
        index += 1;
      } else {
        break;
      }
    }
    lines.push(line);
  }

  if (index < words.length && lines.length) {
    const last = lines.length - 1;
    lines[last] = truncate(`${lines[last]} ${words.slice(index).join(" ")}`, size, maxWidth, opts);
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* GitHub data                                                        */
/* ------------------------------------------------------------------ */

const USER_QUERY = `
  query UltronTelemetry($login: String!) {
    user(login: $login) {
      login
      name
      bio
      followers { totalCount }
      following { totalCount }
      pinnedItems(first: 6, types: REPOSITORY) {
        nodes { ... on Repository { name } }
      }
      repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, isFork: false) {
        totalCount
        nodes {
          name
          description
          isArchived
          isFork
          stargazerCount
          forkCount
          pushedAt
          primaryLanguage { name color }
          languages(first: 10) {
            edges { size node { name color } }
          }
          releases(first: 1, orderBy: { field: CREATED_AT, direction: DESC }) {
            nodes { tagName }
          }
        }
      }
      contributionsCollection {
        totalCommitContributions
        totalPullRequestContributions
        totalIssueContributions
        totalRepositoryContributions
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays { date contributionCount }
          }
        }
      }
    }
  }
`;

function apiHeaders() {
  return {
    Accept: "application/vnd.github+json",
    "User-Agent": "ultron-rogue-core-readme-sync",
    ...(TOKEN ? { Authorization: `bearer ${TOKEN}` } : {}),
  };
}

async function fetchGraphQL(attempt = 1) {
  if (!TOKEN) throw new Error("No GH_TOKEN/GITHUB_TOKEN available for a live refresh.");

  const res = await fetch(GRAPHQL, {
    method: "POST",
    headers: { ...apiHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify({ query: USER_QUERY, variables: { login: LOGIN } }),
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    if (attempt < 4) {
      await new Promise((resolve) => setTimeout(resolve, attempt * 1500));
      return fetchGraphQL(attempt + 1);
    }
    throw new Error(`GitHub GraphQL responded ${res.status}.`);
  }

  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors.map((e) => e.message).join("; "));
  if (!json.data?.user) throw new Error("GitHub returned no user payload.");
  return json.data.user;
}

async function restGet(url) {
  const res = await fetch(url, {
    headers: apiHeaders(),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`GitHub REST responded ${res.status} for ${url}`);
  return res.json();
}

/** REST fallback: repository cards only. Pinned state is GraphQL-only. */
async function fetchRestRepos() {
  const repos = await restGet(
    `${REST}/users/${LOGIN}/repos?per_page=100&type=owner&sort=pushed&direction=desc`,
  );
  const active = repos.filter((repo) => !repo.fork && !repo.archived);
  const out = { nodes: [], core: null };

  for (const repo of active) {
    let release = null;
    try {
      const latest = await restGet(`${REST}/repos/${LOGIN}/${repo.name}/releases/latest`);
      release = latest.tag_name || null;
    } catch {
      // No release, or the unauthenticated rate limit was reached.
    }
    const node = toNode({ ...repo, release, pinned: false }, false);
    if (repo.name.toLowerCase() === LOGIN.toLowerCase()) out.core = node;
    else out.nodes.push(node);
  }

  out.nodes.sort(byPinnedThenPushed);
  return out;
}

function toNode(repo, pinned, login = LOGIN) {
  const release = repo.releases?.nodes?.[0]?.tagName ?? repo.release ?? null;
  const language = repo.primaryLanguage?.name ?? repo.language ?? null;
  const languageColor =
    repo.primaryLanguage?.color ||
    repo.languageColor ||
    (language ? LANG_COLORS[language] : null) ||
    C.rose;

  return {
    name: repo.name,
    file: `${repo.name}.svg`,
    htmlUrl: `https://github.com/${login}/${repo.name}`,
    description: cleanText(repo.description || ""),
    language: language || null,
    languageColor,
    stars: Number(repo.stargazerCount ?? repo.stargazers_count ?? 0),
    forks: Number(repo.forkCount ?? repo.forks_count ?? 0),
    pushedAt: repo.pushedAt ?? repo.pushed_at ?? null,
    release: release ? String(release) : null,
    pinned: Boolean(pinned),
    status: release ? String(release).toUpperCase() : pinned ? "PINNED" : "ACTIVE",
  };
}

function byPinnedThenPushed(a, b) {
  if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
  return new Date(b.pushedAt || 0) - new Date(a.pushedAt || 0);
}

function computeStreaks(days) {
  const today = new Date().toISOString().slice(0, 10);
  let index = days.length - 1;
  if (days[index]?.date === today && days[index].contributionCount === 0) index -= 1;

  let current = 0;
  while (index >= 0 && days[index].contributionCount > 0) {
    current += 1;
    index -= 1;
  }

  let longest = 0;
  let running = 0;
  for (const day of days) {
    if (day.contributionCount > 0) {
      running += 1;
      longest = Math.max(longest, running);
    } else {
      running = 0;
    }
  }
  return { current, longest };
}

function fingerprintOf(payload) {
  const source = JSON.stringify({
    login: payload.login,
    contributions: payload.stats.contributions,
    commits: payload.stats.commits,
    repos: payload.stats.repositories,
    stars: payload.stats.stars,
    followers: payload.stats.followers,
    languages: payload.languages.map((l) => [l.name, l.size]),
    days: payload.weeks.flatMap((w) => (w.contributionDays ?? []).map((d) => `${d.date}:${d.contributionCount}`)),
    nodes: payload.nodes.map((n) => [
      n.name,
      n.description,
      n.language,
      n.stars,
      n.forks,
      n.pushedAt,
      n.release,
      n.pinned,
    ]),
    core: payload.core ? [payload.core.description, payload.core.stars, payload.core.pushedAt] : null,
  });
  return crypto.createHash("sha1").update(source).digest("hex");
}

function buildPayload(user) {
  const allRepos = (user.repositories?.nodes ?? []).filter(Boolean).filter((repo) => !repo.isFork && !repo.isArchived);
  const pinnedNames = new Set((user.pinnedItems?.nodes ?? []).map((item) => item?.name).filter(Boolean));
  const coreRepo = allRepos.find((repo) => repo.name.toLowerCase() === user.login.toLowerCase()) ?? null;
  const nodes = allRepos
    .filter((repo) => repo !== coreRepo)
    .map((repo) => toNode(repo, pinnedNames.has(repo.name), user.login))
    .sort(byPinnedThenPushed);

  const calendar = user.contributionsCollection?.contributionCalendar ?? {};
  const weeks = calendar.weeks ?? [];
  const days = weeks.flatMap((week) => week.contributionDays ?? []);
  const langMap = new Map();

  for (const repo of allRepos) {
    for (const edge of repo.languages?.edges ?? []) {
      const name = edge.node?.name;
      if (!name) continue;
      langMap.set(name, (langMap.get(name) || 0) + Number(edge.size || 0));
    }
  }

  const totalBytes = [...langMap.values()].reduce((sum, size) => sum + size, 0);
  const languages = [...langMap.entries()]
    .map(([name, size]) => ({
      name,
      size,
      percent: totalBytes ? (size / totalBytes) * 100 : 0,
    }))
    .sort((a, b) => b.size - a.size);

  const stars = allRepos.reduce((sum, repo) => sum + (repo.stargazerCount || 0), 0);
  const forks = allRepos.reduce((sum, repo) => sum + (repo.forkCount || 0), 0);
  const contributions = calendar.totalContributions || 0;
  const activeDays = days.filter((day) => day.contributionCount > 0).length;
  const { current, longest } = computeStreaks(days);
  const peak = days.reduce(
    (best, day) => (day.contributionCount > best.count ? { count: day.contributionCount, date: day.date } : best),
    { count: 0, date: null },
  );

  const payload = {
    login: user.login,
    generatedAt: new Date().toISOString(),
    source: "graphql",
    profile: {
      name: user.name || "ZIA",
      bio: user.bio || "",
      followers: user.followers?.totalCount || 0,
      following: user.following?.totalCount || 0,
    },
    stats: {
      contributions,
      commits: user.contributionsCollection?.totalCommitContributions || 0,
      pullRequests: user.contributionsCollection?.totalPullRequestContributions || 0,
      issues: user.contributionsCollection?.totalIssueContributions || 0,
      repositories: allRepos.length,
      stars,
      forks,
      followers: user.followers?.totalCount || 0,
      following: user.following?.totalCount || 0,
      activeDays,
      currentStreak: current,
      longestStreak: longest,
      topLanguage: languages[0]?.name || "NONE",
      totalBytes,
      peak,
    },
    languages,
    weeks,
    last14: days.slice(-14),
    nodes,
    core: coreRepo ? toNode(coreRepo, pinnedNames.has(coreRepo.name), user.login) : null,
  };
  payload.fingerprint = fingerprintOf(payload);
  return payload;
}

function emptyPayload(repos) {
  return {
    login: LOGIN,
    generatedAt: new Date().toISOString(),
    source: "rest-only",
    profile: { name: "ZIA", bio: "", followers: 0, following: 0 },
    stats: {
      contributions: 0,
      commits: 0,
      pullRequests: 0,
      issues: 0,
      repositories: repos.nodes.length + (repos.core ? 1 : 0),
      stars: repos.nodes.reduce((sum, node) => sum + node.stars, 0),
      forks: repos.nodes.reduce((sum, node) => sum + node.forks, 0),
      followers: 0,
      following: 0,
      activeDays: 0,
      currentStreak: 0,
      longestStreak: 0,
      topLanguage: "NONE",
      totalBytes: 0,
      peak: { count: 0, date: null },
    },
    languages: [],
    weeks: [],
    last14: [],
    nodes: repos.nodes,
    core: repos.core,
  };
}

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, "utf8"));
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Shared SVG components (1200 px data cards)                         */
/* ------------------------------------------------------------------ */

const panelPath = (height) => `M1 1H1152L1199 48V${height - 1}H1Z`;

function commonDefs(height) {
  return `
    <linearGradient id="cardBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B0B0E"/>
      <stop offset=".52" stop-color="#08080A"/>
      <stop offset="1" stop-color="#050505"/>
    </linearGradient>
    <radialGradient id="cardHalo" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#C00606" stop-opacity=".22"/>
      <stop offset=".55" stop-color="#780202" stop-opacity=".08"/>
      <stop offset="1" stop-color="#4A0000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="numGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#F2F5F8"/>
      <stop offset=".55" stop-color="#C4CDD7"/>
      <stop offset="1" stop-color="#737F8D"/>
    </linearGradient>
    <linearGradient id="redGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#5E0202"/>
      <stop offset=".45" stop-color="#C40707"/>
      <stop offset="1" stop-color="#FF2A1A"/>
    </linearGradient>
    <linearGradient id="barGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#520101"/>
      <stop offset=".35" stop-color="#9D0606"/>
      <stop offset=".78" stop-color="#E40A0A"/>
      <stop offset="1" stop-color="#FF5A4A"/>
    </linearGradient>
    <linearGradient id="barGradHot" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#7A0202"/>
      <stop offset=".35" stop-color="#C40707"/>
      <stop offset=".76" stop-color="#FF1E12"/>
      <stop offset="1" stop-color="#FF9A8E"/>
    </linearGradient>
    <linearGradient id="dividerGrad" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#38424E" stop-opacity="0"/>
      <stop offset=".5" stop-color="#46515E"/>
      <stop offset="1" stop-color="#38424E" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="redRail" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#E10600" stop-opacity="0"/>
      <stop offset=".28" stop-color="#E10600" stop-opacity=".8"/>
      <stop offset=".72" stop-color="#E10600" stop-opacity=".8"/>
      <stop offset="1" stop-color="#E10600" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="sweepGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FF2A1A" stop-opacity="0"/>
      <stop offset=".7" stop-color="#FF2A1A" stop-opacity=".06"/>
      <stop offset="1" stop-color="#FF8A7E" stop-opacity=".16"/>
    </linearGradient>
    <linearGradient id="gridSweep" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FF2A1A" stop-opacity="0"/>
      <stop offset=".5" stop-color="#FF2A1A" stop-opacity=".25"/>
      <stop offset="1" stop-color="#FF2A1A" stop-opacity="0"/>
    </linearGradient>
    <pattern id="gridPattern" width="24" height="24" patternUnits="userSpaceOnUse">
      <path d="M24 0H0V24" fill="none" stroke="${C.grid}" stroke-width=".55" opacity=".5"/>
      <circle cx="0" cy="0" r=".7" fill="#2B3541" opacity=".45"/>
    </pattern>
    <pattern id="barcode" width="32" height="12" patternUnits="userSpaceOnUse">
      <rect width="32" height="12" fill="none"/>
      <rect x="0" width="2" height="12" fill="#6A7583"/>
      <rect x="5" width="1" height="12" fill="#6A7583"/>
      <rect x="8" width="3" height="12" fill="#6A7583"/>
      <rect x="14" width="1" height="12" fill="#6A7583"/>
      <rect x="18" width="2" height="12" fill="#6A7583"/>
      <rect x="23" width="1" height="12" fill="#6A7583"/>
      <rect x="27" width="3" height="12" fill="#6A7583"/>
    </pattern>
    <filter id="redGlow" x="-120%" y="-120%" width="340%" height="340%">
      <feGaussianBlur stdDeviation="4" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <filter id="cardGrain" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency=".85 .06" numOctaves="2" seed="9" result="n"/>
      <feColorMatrix in="n" type="saturate" values="0"/>
      <feComponentTransfer><feFuncA type="linear" slope=".35"/></feComponentTransfer>
    </filter>
    <clipPath id="cardClip"><path d="${panelPath(height)}"/></clipPath>
  `;
}

const commonCss = `
  .reveal { animation: rise .9s cubic-bezier(.16,.8,.24,1) both; }
  .bar { transform-box: fill-box; transform-origin: center bottom; animation: barGrow 1.25s cubic-bezier(.2,.8,.25,1) both; }
  .fillbar { transform-box: fill-box; transform-origin: left center; animation: fillGrow 1.5s cubic-bezier(.16,.8,.24,1) both; }
  .week { animation: cellIn .5s ease both; }
  .pulse { animation: pulse 3.6s ease-in-out infinite; }
  .hot { filter: drop-shadow(0 0 3px rgba(255,42,26,.55)); }
  @keyframes rise { from { opacity: 0; transform: translateY(12px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes barGrow { from { transform: scaleY(0); } to { transform: scaleY(1); } }
  @keyframes fillGrow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @keyframes cellIn { from { opacity: 0; } to { opacity: 1; } }
  @keyframes pulse { 0%,100% { opacity: .4; } 45% { opacity: 1; } 55% { opacity: .8; } }
  @media (prefers-reduced-motion: reduce) {
    .reveal, .bar, .fillbar, .week, .pulse { animation: none !important; }
  }
`;

function cardShell(height, { title, desc, label, kicker, sync, index, serial, extraDefs = "", body }) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 ${height}" width="1200" height="${height}" role="img" aria-labelledby="t d">
  <title id="t">${esc(title)}</title>
  <desc id="d">${esc(desc)}</desc>
  <defs>${commonDefs(height)}${extraDefs}</defs>
  <style>${commonCss}</style>

  <rect width="1200" height="${height}" fill="${C.void}"/>
  <g clip-path="url(#cardClip)">
    <path d="${panelPath(height)}" fill="url(#cardBg)"/>
    <rect width="1200" height="${height}" fill="url(#gridPattern)" opacity=".55"/>
    <ellipse cx="1060" cy="26" rx="380" ry="240" fill="url(#cardHalo)"/>
    <g fill="none" stroke="#22222B" opacity=".55">
      <path d="M1 92H90M1110 92H1199"/>
      <path d="M32 ${height - 46}H120M1080 ${height - 46}H1168"/>
      <circle cx="1150" cy="${height - 54}" r="24" stroke-dasharray="1 6"/>
      <path d="M1150 ${height - 88}V${height - 78}"/>
    </g>
    <rect width="1200" height="${height}" filter="url(#cardGrain)" opacity=".035"/>

    <!-- header -->
    <g>
      <rect x="32" y="27" width="7" height="7" fill="${C.red}" class="pulse"/>
      <text x="50" y="38" font-family="Arial Black, Impact, sans-serif" font-size="15" font-weight="900" letter-spacing="3.2" fill="${C.silver}">${esc(label)}</text>
      <text x="32" y="55" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2.2" fill="${C.dim}">${esc(kicker)}</text>
      <text x="1128" y="33" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="1.6" fill="#6E7A88">${esc(sync)}</text>
      <text x="1128" y="51" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.8" fill="#7C8795">LIVE // ROGUE CORE ${esc(index)}</text>
      <path d="M1 66H1199" stroke="#232C37"/>
      <path d="M806 66H1128" stroke="url(#redRail)" stroke-width="2"/>
    </g>

    ${body}

    <!-- footer -->
    <g>
      <text x="32" y="${height - 12}" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="2.2" fill="#46515E">ULTRON // ROGUE CORE</text>
      <rect x="1124" y="${height - 24}" width="66" height="11" fill="url(#barcode)" opacity=".55"/>
      <text x="1106" y="${height - 12}" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="1.6" fill="#46515E">${esc(serial)}</text>
    </g>
  </g>

  <path d="${panelPath(height)}" fill="none" stroke="${C.border}"/>
  <g stroke="${C.red}" fill="none" stroke-width="2">
    <path d="M1 34V1H34"/>
    <path d="M1199 ${height - 34}V${height - 1}H1165"/>
  </g>
  <path d="M1152 1H1172L1199 28V48" fill="none" stroke="#4A5563" opacity=".8"/>
  <path d="M1180 29L1199 48" stroke="${C.red}" stroke-width="1.4" opacity=".65"/>
  <g fill="#4A5563" opacity=".7">
    <rect x="1148" y="60" width="2" height="6"/>
    <rect x="1153" y="60" width="1" height="6"/>
    <rect x="1157" y="60" width="3" height="6"/>
    <rect x="1163" y="60" width="1" height="6"/>
  </g>
</svg>`;
}

/* ------------------------------------------------------------------ */
/* Stats card                                                         */
/* ------------------------------------------------------------------ */

function renderStats(data) {
  const s = data.stats;
  const sync = formatSync(data.generatedAt);
  const density = Math.min(100, (s.contributions / 365) * 100);
  const avg = (s.contributions / 365).toFixed(2);
  const max14 = Math.max(1, ...data.last14.map((d) => d.contributionCount));
  const barX0 = 812;
  const barBase = 228;
  const barW = 20;
  const barGap = 4;
  const chartH = 72;

  const bars = data.last14
    .map((day, i) => {
      const count = day.contributionCount;
      const h = count === 0 ? 3 : Math.max(7, Math.round((count / max14) * chartH));
      const x = barX0 + i * (barW + barGap);
      const fill = count === 0 ? "#1A1A22" : "url(#barGrad)";
      return `
        <rect x="${x}" y="156" width="${barW}" height="${chartH}" fill="#0E0E12"/>
        <rect class="bar" style="animation-delay:${(0.25 + i * 0.04).toFixed(2)}s" x="${x}" y="${barBase - h}" width="${barW}" height="${h}" fill="${fill}"/>
        ${count > 0 ? `<rect x="${x}" y="${barBase - h}" width="${barW}" height="1.4" fill="#FF7A6E" opacity=".8"/>` : ""}
      `;
    })
    .join("");

  const body = `
    <g class="reveal">
      <text x="32" y="105" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10.5" letter-spacing="2.6" fill="#798593">CONTRIBUTIONS / 365D</text>
      <text x="28" y="196" font-family="Arial Black, Impact, sans-serif" font-size="${fitSize(s.contributions, [94, 82, 66])}" font-weight="900" letter-spacing="-2" fill="url(#numGrad)">${fmtNum(s.contributions)}</text>
      <text x="33" y="220" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2.2" fill="#5E6470">TOTAL RECORDED IMPACT</text>
      <text x="322" y="220" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.6" fill="#A50A0A">AVG ${avg} / DAY</text>
      <rect x="32" y="234" width="290" height="3" fill="#16161C"/>
      <rect x="32" y="234" width="${(density * 2.9).toFixed(1)}" height="3" fill="url(#redGrad)"/>
      <circle cx="${(32 + density * 2.9).toFixed(1)}" cy="235.5" r="2.2" fill="#FF5A4A"/>
    </g>

    <path d="M360 92V254" stroke="url(#dividerGrad)"/>

    <g class="reveal" style="animation-delay:.12s">
      <text x="394" y="107" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="2.2" fill="#677381">COMMITS</text>
      <text x="394" y="144" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="34" font-weight="700" fill="${C.silver}">${fmtNum(s.commits)}</text>
      <rect x="386" y="115" width="2" height="32" fill="#9B0808"/>
      <text x="394" y="205" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="2.2" fill="#677381">STARS EARNED</text>
      <text x="394" y="242" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="34" font-weight="700" fill="${C.silver}">${fmtNum(s.stars)}</text>
      <rect x="386" y="213" width="2" height="32" fill="#5E0202"/>
    </g>

    <g class="reveal" style="animation-delay:.2s">
      <text x="592" y="107" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="2.2" fill="#677381">REPOSITORIES</text>
      <text x="592" y="144" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="34" font-weight="700" fill="${C.silver}">${fmtNum(s.repositories)}</text>
      <rect x="584" y="115" width="2" height="32" fill="#5E0202"/>
      <text x="592" y="205" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="11" letter-spacing="2.2" fill="#677381">FOLLOWERS</text>
      <text x="592" y="242" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="34" font-weight="700" fill="${C.silver}">${fmtNum(s.followers)}</text>
      <rect x="584" y="213" width="2" height="32" fill="#9B0808"/>
    </g>

    <path d="M790 92V254" stroke="url(#dividerGrad)"/>

    <g class="reveal" style="animation-delay:.28s">
      <text x="812" y="106" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2.2" fill="#677381">ACTIVITY VECTOR / 14D</text>
      <text x="1168" y="106" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.4" fill="#8F0A0A">PEAK ${fmtNum(max14)}</text>
      <path d="M812 156H1152M812 228H1152" stroke="#1A1A22"/>
      <path d="M812 192H1152" stroke="#161620" stroke-dasharray="2 7"/>
      ${bars}
      <text x="812" y="254" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.4" fill="#46515E">14 CYCLES AGO</text>
      <text x="1152" y="254" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.4" fill="#46515E">TODAY</text>
    </g>

    <path d="M1 272H1199" stroke="#232C37"/>
    <g class="reveal" style="animation-delay:.36s">
      <g font-family="Consolas, SFMono-Regular, Menlo, monospace">
        <rect x="32" y="292" width="4" height="4" fill="#9B0808"/>
        <text x="44" y="297" font-size="10" letter-spacing="1.8" fill="#677381">ACTIVE DAYS</text>
        <text x="32" y="320" font-size="20" fill="${C.silver}">${fmtNum(s.activeDays)}</text>

        <rect x="210" y="292" width="4" height="4" fill="#9B0808"/>
        <text x="222" y="297" font-size="10" letter-spacing="1.8" fill="#677381">CURRENT STREAK</text>
        <text x="210" y="320" font-size="20" fill="${C.silver}">${pad2(s.currentStreak)} <tspan font-size="10" fill="#6A7684">D</tspan></text>

        <rect x="388" y="292" width="4" height="4" fill="#9B0808"/>
        <text x="400" y="297" font-size="10" letter-spacing="1.8" fill="#677381">LONGEST STREAK</text>
        <text x="388" y="320" font-size="20" fill="${C.silver}">${pad2(s.longestStreak)} <tspan font-size="10" fill="#6A7684">D</tspan></text>

        <rect x="566" y="292" width="4" height="4" fill="#9B0808"/>
        <text x="578" y="297" font-size="10" letter-spacing="1.8" fill="#677381">TOP LANGUAGE</text>
        <text x="566" y="320" font-size="${s.topLanguage.length > 10 ? 12 : 15}" fill="${C.silver}">${esc(s.topLanguage.toUpperCase())}</text>

        <rect x="812" y="292" width="4" height="4" fill="#9B0808"/>
        <text x="824" y="297" font-size="10" letter-spacing="1.8" fill="#677381">SOURCE MASS</text>
        <text x="812" y="320" font-size="15" fill="${C.silver}">${formatBytes(s.totalBytes)}</text>
      </g>
    </g>
  `;

  return cardShell(380, {
    title: "Ultron system telemetry — animated GitHub stats",
    desc: `Live public GitHub stats for ${data.login}: ${s.contributions} contributions, ${s.commits} commits, ${s.repositories} repositories, ${s.stars} stars and ${s.followers} followers.`,
    label: "SYSTEM TELEMETRY",
    kicker: "PUBLIC SIGNAL / CONTRIBUTION DENSITY / IDENTITY VECTOR",
    sync,
    index: "02 / 06",
    serial: "UC-02 / TELEMETRY",
    body,
  });
}

/* ------------------------------------------------------------------ */
/* Language stack card                                                */
/* ------------------------------------------------------------------ */

function renderLanguages(data) {
  const s = data.stats;
  const sync = formatSync(data.generatedAt);
  const rows = data.languages.slice(0, 6);
  const rowTop = 112;
  const rowH = 43;
  const trackX = 300;
  const trackW = 720;

  const rowMarkup = rows
    .map((lang, i) => {
      const y = rowTop + i * rowH;
      const width = Math.max(5, (lang.percent / 100) * trackW);
      const barY = y - 8;
      const pct = percentLabel(lang.percent);
      const delay = 0.2 + i * 0.12;
      const isTop = i === 0;
      return `
        <g class="reveal" style="animation-delay:${(0.08 + i * 0.07).toFixed(2)}s">
          <text x="32" y="${y}" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1" fill="${isTop ? "#FF3B2F" : "#8D0A0A"}">${pad2(i + 1)}</text>
          <text x="66" y="${y}" font-family="Arial, Helvetica, sans-serif" font-size="18" font-weight="700" letter-spacing="1.2" fill="${C.silver}">${esc(lang.name.toUpperCase())}</text>
          <text x="280" y="${y}" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1" fill="#576271">${formatBytes(lang.size)}</text>
          <rect x="${trackX}" y="${barY}" width="${trackW}" height="10" fill="#0E0E12" stroke="#1D1D26"/>
          <g class="fillbar" style="animation-delay:${delay.toFixed(2)}s">
            <rect x="${trackX}" y="${barY}" width="${width.toFixed(1)}" height="10" fill="url(#${isTop ? "barGradHot" : "barGrad"})"/>
            <rect x="${trackX}" y="${barY}" width="${width.toFixed(1)}" height="1.2" fill="#FF9A8E" opacity="${isTop ? ".85" : ".4"}"/>
          </g>
          <path d="M${(trackX + width).toFixed(1)} ${barY - 2}V${barY + 12}" stroke="${isTop ? "#FF6A5E" : "#7A0707"}" stroke-width="1.2"/>
          <text x="1168" y="${y}" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="20" font-weight="700" fill="${C.silver}">${esc(pct)}<tspan font-size="10" fill="#6A7684">%</tspan></text>
          <path d="M32 ${y + 21}H1168" stroke="#1A1A22" stroke-width=".7" opacity=".75"/>
        </g>
      `;
    })
    .join("");

  const ticks = [0.25, 0.5, 0.75]
    .map((p) => `<path d="M${trackX + p * trackW} 150V340" stroke="#1A1A22" stroke-dasharray="1 7"/>`)
    .join("");

  const body = `
    <g class="reveal">
      <text x="32" y="88" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2.2" fill="#5E6470">SOURCE COMPOSITION BY BYTES / PUBLIC REPOSITORIES ONLY</text>
      <text x="1168" y="88" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.6" fill="#A50A0A">PRIMARY / ${esc(s.topLanguage.toUpperCase())}</text>
    </g>
    ${ticks}
    ${rowMarkup}
    <g class="reveal" style="animation-delay:.8s">
      <path d="M1 370H1199" stroke="#232C37"/>
      <text x="32" y="398" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2" fill="#677381">SOURCE MASS <tspan fill="${C.silver}">${formatBytes(s.totalBytes)}</tspan></text>
      <text x="432" y="398" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2" fill="#677381">DETECTED <tspan fill="${C.silver}">${pad2(data.languages.length)}</tspan> LANGUAGES</text>
      <text x="1168" y="398" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2" fill="#5E6470">LOADOUT INDEX 03 / 06</text>
    </g>
  `;

  return cardShell(430, {
    title: "Ultron language stack — neural loadout",
    desc: `Language composition for ${data.login}, led by ${s.topLanguage} at ${percentLabel(rows[0]?.percent ?? 0)} percent.`,
    label: "NEURAL LOADOUT",
    kicker: "LANGUAGE STACK / BYTE MASS / SOURCE COMPOSITION",
    sync,
    index: "03 / 06",
    serial: "UC-03 / LOADOUT",
    body,
  });
}

/* ------------------------------------------------------------------ */
/* Contribution heatmap                                               */
/* ------------------------------------------------------------------ */

function renderHeatmap(data) {
  const s = data.stats;
  const sync = formatSync(data.generatedAt);
  const weeks = data.weeks;
  const gridX = 94;
  const gridY = 132;
  const cell = 14;
  const gap = 4;
  const step = cell + gap;
  const gridW = weeks.length * step - gap;
  const gridH = 7 * step - gap;
  const level = (count) => {
    if (count === 0) return 0;
    if (count <= 2) return 1;
    if (count <= 5) return 2;
    if (count <= 11) return 3;
    return 4;
  };
  const fills = ["#101014", "#350707", "#5C0808", "#920909", "#E00A0A"];

  let lastMonth = -1;
  let lastLabelX = -100;
  const monthLabels = [];
  for (let w = 0; w < weeks.length; w++) {
    const day = weeks[w]?.contributionDays?.[0];
    if (!day) continue;
    const date = parseDate(day.date);
    const month = date.getUTCMonth();
    if (month !== lastMonth) {
      lastMonth = month;
      const x = gridX + w * step;
      if (x - lastLabelX >= 32) {
        monthLabels.push(`<text x="${x}" y="118" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.4" fill="#5E6470">${MONTHS[month]}</text>`);
        lastLabelX = x;
      }
    }
  }

  const cells = weeks
    .map((week, w) => {
      const days = week.contributionDays ?? [];
      const rects = days
        .map((day, d) => {
          const x = gridX + w * step;
          const y = gridY + d * step;
          const lv = level(day.contributionCount);
          const fill = fills[lv];
          const stroke = lv === 0 ? "#1D1D26" : "none";
          return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="1.6" fill="${fill}" stroke="${stroke}" class="${lv === 4 ? "hot" : ""}"><title>${day.date} — ${day.contributionCount} contribution${day.contributionCount === 1 ? "" : "s"}</title></rect>`;
        })
        .join("");
      return `<g class="week" style="animation-delay:${(0.25 + w * 0.018).toFixed(3)}s">${rects}</g>`;
    })
    .join("");

  const dayLabels = [
    [1, "MON"],
    [3, "WED"],
    [5, "FRI"],
  ]
    .map(
      ([d, label]) =>
        `<text x="${gridX - 14}" y="${gridY + d * step + 10.5}" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1" fill="#5E6470">${label}</text>`,
    )
    .join("");

  const peak = s.peak?.date
    ? `${fmtNum(s.peak.count)} / ${MONTHS[parseDate(s.peak.date).getUTCMonth()]} ${parseDate(s.peak.date).getUTCDate()}`
    : "0";

  const legend = [
    [0, "NULL"],
    [1, "TRACE"],
    [2, "LOW"],
    [3, "HIGH"],
    [4, "PEAK"],
  ]
    .map(
      ([lv, label], i) =>
        `<rect x="1080" y="${157 + i * 20}" width="11" height="11" rx="1.4" fill="${fills[lv]}" stroke="${lv === 0 ? "#1D1D26" : "none"}"/><text x="1100" y="${167 + i * 20}" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="1.3" fill="#5E6470">${label}</text>`,
    )
    .join("");

  const extraDefs = `\n    <clipPath id="gridClip"><rect x="${gridX}" y="${gridY}" width="${gridW}" height="${gridH}"/></clipPath>`;

  const body = `
    <g class="reveal">
      <text x="32" y="88" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="2.2" fill="#5E6470">PUBLIC ACTIVITY / TRAILING 365 DAYS / UTC</text>
      <text x="1168" y="88" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="10" letter-spacing="1.6" fill="#A50A0A">PEAK ${esc(peak)}</text>
    </g>
    <g class="reveal" style="animation-delay:.1s">
      ${monthLabels.join("")}
      ${dayLabels}
      ${cells}
      <g clip-path="url(#gridClip)">
        <rect x="${gridX - 70}" y="${gridY}" width="70" height="${gridH}" fill="url(#gridSweep)" opacity=".25">
          <animate attributeName="x" values="${gridX - 70};${gridX + gridW};${gridX + gridW}" keyTimes="0;.75;1" dur="12s" repeatCount="indefinite"/>
        </rect>
      </g>
      <rect x="${gridX - 0.5}" y="${gridY - 0.5}" width="${gridW + 1}" height="${gridH + 1}" fill="none" stroke="#26262F"/>
    </g>

    <text x="1080" y="143" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="8" letter-spacing="1.8" fill="#677381">SIGNAL DENSITY</text>
    ${legend}

    <path d="M1 286H1199" stroke="#232C37"/>
    <g class="reveal" style="animation-delay:.5s">
      <g font-family="Consolas, SFMono-Regular, Menlo, monospace">
        <text x="32" y="307" font-size="10" letter-spacing="1.8" fill="#677381">CURRENT STREAK</text>
        <text x="32" y="332" font-size="20" fill="${C.silver}">${pad2(s.currentStreak)} <tspan font-size="10" fill="#6A7684">DAYS</tspan></text>

        <text x="210" y="307" font-size="10" letter-spacing="1.8" fill="#677381">LONGEST STREAK</text>
        <text x="210" y="332" font-size="20" fill="${C.silver}">${pad2(s.longestStreak)} <tspan font-size="10" fill="#6A7684">DAYS</tspan></text>

        <text x="388" y="307" font-size="10" letter-spacing="1.8" fill="#677381">ACTIVE DAYS</text>
        <text x="388" y="332" font-size="20" fill="${C.silver}">${fmtNum(s.activeDays)} <tspan font-size="10" fill="#6A7684">/ 365</tspan></text>

        <text x="566" y="307" font-size="10" letter-spacing="1.8" fill="#677381">TOTAL CONTRIBUTIONS</text>
        <text x="566" y="332" font-size="20" fill="${C.silver}">${fmtNum(s.contributions)}</text>

        <text x="812" y="307" font-size="10" letter-spacing="1.8" fill="#677381">CYCLE</text>
        <text x="812" y="332" font-size="20" fill="${C.silver}">${weeks.length}W <tspan font-size="10" fill="#6A7684">/ 365D</tspan></text>
      </g>
    </g>
  `;

  return cardShell(400, {
    title: "Ultron contribution matrix — animated heatmap",
    desc: `Contribution heatmap for ${data.login}: ${s.contributions} contributions across the trailing year, ${s.activeDays} active days and a longest streak of ${s.longestStreak} days.`,
    label: "CONTRIBUTION MATRIX",
    kicker: "DAILY SIGNAL / 53 CYCLES / CONTRIBUTION DENSITY",
    sync,
    index: "04 / 06",
    serial: "UC-04 / MATRIX",
    extraDefs,
    body,
  });
}

/* ------------------------------------------------------------------ */
/* Repository node cards (600 px, two per row)                        */
/* ------------------------------------------------------------------ */

const NODE_W = 600;
const NODE_H = 252;
const CORE_W = 1200;
const CORE_H = 200;

const panelFor = (width, height) => `M1 1H${width - 20}L${width - 1} 20V${height - 1}H1Z`;

const nodeCss = `
  .pulse { animation: pulse 4.2s ease-in-out infinite; }
  .sweep { animation: sweep 7.5s linear infinite; }
  @keyframes pulse { 0%,100% { opacity: .35; } 48% { opacity: 1; } 56% { opacity: .7; } }
  @keyframes sweep { 0% { transform: translateX(-140px); opacity: 0; } 18% { opacity: .5; } 100% { transform: translateX(700px); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .pulse, .sweep { animation: none !important; } }
`;

function nodeDefs(width, height) {
  return `
    <linearGradient id="nBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0B0B0E"/>
      <stop offset=".6" stop-color="#070709"/>
      <stop offset="1" stop-color="#050505"/>
    </linearGradient>
    <radialGradient id="nHalo" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#C00606" stop-opacity=".2"/>
      <stop offset=".6" stop-color="#780202" stop-opacity=".07"/>
      <stop offset="1" stop-color="#4A0000" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="nRed" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#E11D48"/>
      <stop offset=".6" stop-color="#E10600"/>
      <stop offset="1" stop-color="#E10600" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="nScan" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#FF2A1A" stop-opacity="0"/>
      <stop offset=".5" stop-color="#FF2A1A" stop-opacity=".08"/>
      <stop offset="1" stop-color="#FF2A1A" stop-opacity="0"/>
    </linearGradient>
    <pattern id="nGrid" width="22" height="22" patternUnits="userSpaceOnUse">
      <path d="M22 0H0V22" fill="none" stroke="${C.grid}" stroke-width=".5" opacity=".45"/>
      <circle cx="0" cy="0" r=".6" fill="#2A2A34" opacity=".5"/>
    </pattern>
    <clipPath id="nClip"><path d="${panelFor(width, height)}"/></clipPath>
  `;
}

const NODE_PANEL = (height) => panelFor(NODE_W, height);

const badgeTones = {
  release: { fill: "#170406", stroke: "#5B0A14", text: "#FF6A5E" },
  pinned: { fill: "#170406", stroke: "#7A0303", text: "#FF2A1A" },
  active: { fill: "#0B0B0E", stroke: "#26262F", text: "#8B97A5" },
};

function statusBadge(status, node, rightEdge = 574) {
  const tone = node.release ? "release" : node.pinned ? "pinned" : "active";
  const palette = badgeTones[tone];
  const width = Math.max(56, Math.round(measure(status, 9, { mono: true, tracking: 1.4 })) + 18);
  const x = rightEdge - width;
  return {
    width,
    markup: `
      <rect x="${x}" y="14" width="${width}" height="18" fill="${palette.fill}" stroke="${palette.stroke}"/>
      <rect x="${x}" y="14" width="2" height="18" fill="${tone === "active" ? "#3A3A46" : C.red}"/>
      <text x="${x + width / 2 + 1}" y="26.5" text-anchor="middle" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="9" letter-spacing="1.4" fill="${palette.text}">${esc(status)}</text>
    `,
  };
}

function metaRow(node) {
  const langLabel = truncate(node.language ? node.language.toUpperCase() : "UNDECLARED", 12, 232, { mono: true, tracking: 0.6 });
  return `
    <g font-family="Consolas, SFMono-Regular, Menlo, monospace">
      <text x="26" y="168" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">LANGUAGE</text>
      <text x="300" y="168" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">STARS</text>
      <text x="400" y="168" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">FORKS</text>
      <text x="500" y="168" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">PUSHED</text>

      <circle cx="30" cy="184.5" r="3.2" fill="${esc(node.languageColor)}"/>
      <circle cx="30" cy="184.5" r="5.6" fill="none" stroke="${esc(node.languageColor)}" opacity=".28"/>
      <text x="40" y="188" font-size="12" letter-spacing=".6" fill="${C.silver}">${esc(langLabel)}</text>

      <text x="300" y="188" font-size="12" fill="${C.silver}">${fmtNum(node.stars)}</text>
      <text x="400" y="188" font-size="12" fill="${C.silver}">${fmtNum(node.forks)}</text>
      <text x="500" y="188" font-size="11" letter-spacing=".2" fill="#8B97A5">${formatPushed(node.pushedAt)}</text>
    </g>
  `;
}

function nodeChrome(height, index, extraLabel = "") {
  const idxLabel = `NODE_${pad2(index + 1)}${extraLabel}`;
  return `
    <g clip-path="url(#nClip)">
      <path d="${NODE_PANEL(height)}" fill="url(#nBg)"/>
      <rect width="${NODE_W}" height="${height}" fill="url(#nGrid)" opacity=".5"/>
      <ellipse cx="560" cy="18" rx="190" ry="120" fill="url(#nHalo)"/>
      <rect class="sweep" x="-140" y="0" width="140" height="${height}" fill="url(#nScan)" opacity=".3"/>
    </g>
    <path d="${NODE_PANEL(height)}" fill="none" stroke="${C.border}"/>
    <path d="M1 30V1H30" fill="none" stroke="${C.red}" stroke-width="2"/>
    <path d="M599 ${height - 30}V${height - 1}H570" fill="none" stroke="${C.red}" stroke-width="2"/>
    <path d="M580 1H591L599 9V20" fill="none" stroke="#4A5563" opacity=".7"/>
    <path d="M587 8L599 20" stroke="${C.rose}" stroke-width="1.1" opacity=".55"/>

    <rect x="26" y="22" width="6" height="6" fill="${C.red}" class="pulse"/>
    <text x="38" y="28" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="9" letter-spacing="2" fill="#6B6B78">${esc(idxLabel)}</text>
    <text x="${NODE_W - 26}" y="${height - 12}" text-anchor="end" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="1.8" fill="#3E3E48">UC-N${pad2(index + 1)}</text>
  `;
}

function renderNodeCard(node, index) {
  const title = node.name.toUpperCase();
  const titleOpts = { bold: true, tracking: 0.8 };
  const titleSize = fitFontSize(title, [21, 19, 17, 15], 500, titleOpts);
  const titleText = truncate(title, titleSize, 500, titleOpts);
  const badge = statusBadge(node.status, node);
  const description = node.description || "No description filed. Read the source.";
  const descLines = wrapLines(description, 12, 548, 2, { mono: true, tracking: 0.2 });
  const reticle = `
    <g fill="none" stroke="#3C3C48" opacity=".55">
      <circle cx="574" cy="50" r="10" stroke-dasharray="2 4"/>
      <path d="M574 37V43M574 57V63M561 50H567M581 50H587"/>
      <circle cx="574" cy="50" r="1.2" fill="#3C3C48" stroke="none"/>
    </g>
  `;

  const body = `${nodeChrome(NODE_H, index, node.pinned ? " // PINNED" : "")}
    ${badge.markup}
    ${reticle}
    <text x="26" y="74" font-family="Arial Black, Impact, sans-serif" font-size="${titleSize}" font-weight="900" letter-spacing=".8" fill="${C.white}">${esc(titleText)}</text>

    <path d="M26 86H574" stroke="#26262F"/>
    <path d="M26 86H126" stroke="url(#nRed)" stroke-width="2"/>

    <g font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="12" fill="#9AA2AE">
      <text x="26" y="106">${esc(descLines[0] ?? "")}</text>
      <text x="26" y="122">${esc(descLines[1] ?? "")}</text>
    </g>

    <path d="M26 148H574" stroke="#1D1D26"/>
    ${metaRow(node)}

    <rect x="26" y="224" width="120" height="2" fill="url(#nRed)"/>
    <rect x="1" y="${NODE_H - 1}" width="${NODE_W - 2}" height="1" fill="${C.red}" opacity=".16"/>
    <text x="26" y="240" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="7.5" letter-spacing="2" fill="#3E3E48">LIVE // UPLINK OPEN</text>
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${NODE_W} ${NODE_H}" width="${NODE_W}" height="${NODE_H}" role="img" aria-labelledby="nTitle nDesc">
  <title id="nTitle">${esc(`${node.name} — ${node.language || "no primary language"} — ${node.status}`)}</title>
  <desc id="nDesc">${esc(description)}</desc>
  <defs>${nodeDefs(NODE_W, NODE_H)}</defs>
  <style>${nodeCss}</style>
  <rect width="${NODE_W}" height="${NODE_H}" fill="${C.void}"/>
  ${body}
</svg>`;
}

function renderCoreCard(node) {
  const title = node.name.toUpperCase();
  const titleText = truncate(title, 22, 760, { bold: true, tracking: 0.8 });
  const badge = statusBadge(node.status === "ACTIVE" ? "SOURCE" : node.status, node, 1174);
  const description = node.description || "No description filed. Read the source.";
  const descLines = wrapLines(description, 12, 1142, 2, { mono: true, tracking: 0.2 });

  const corePanel = panelFor(CORE_W, CORE_H);
  const body = `
    <g clip-path="url(#nClip)">
      <path d="${corePanel}" fill="url(#nBg)"/>
      <rect width="1200" height="${CORE_H}" fill="url(#nGrid)" opacity=".5"/>
      <ellipse cx="1080" cy="20" rx="360" ry="150" fill="url(#nHalo)"/>
      <rect class="sweep" x="-140" y="0" width="140" height="${CORE_H}" fill="url(#nScan)" opacity=".3"/>
    </g>
    <path d="${corePanel}" fill="none" stroke="${C.border}"/>
    <path d="M1 30V1H30" fill="none" stroke="${C.red}" stroke-width="2"/>
    <path d="M1199 ${CORE_H - 30}V${CORE_H - 1}H1168" fill="none" stroke="${C.red}" stroke-width="2"/>
    <path d="M1152 1H1172L1199 28V48" fill="none" stroke="#4A5563" opacity=".7"/>
    <path d="M1180 29L1199 48" stroke="${C.rose}" stroke-width="1.2" opacity=".55"/>

    <rect x="26" y="22" width="6" height="6" fill="${C.red}" class="pulse"/>
    <text x="38" y="28" font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="9" letter-spacing="2" fill="#6B6B78">CORE SYSTEM // SOURCE OF TRUTH</text>
    ${badge.markup}

    <text x="26" y="70" font-family="Arial Black, Impact, sans-serif" font-size="22" font-weight="900" letter-spacing=".8" fill="${C.white}">${esc(titleText)}</text>
    <path d="M26 82H1168" stroke="#26262F"/>
    <path d="M26 82H186" stroke="url(#nRed)" stroke-width="2"/>

    <g font-family="Consolas, SFMono-Regular, Menlo, monospace" font-size="12" fill="#9AA2AE">
      <text x="26" y="102">${esc(descLines[0] ?? "")}</text>
      <text x="26" y="118">${esc(descLines[1] ?? "")}</text>
    </g>

    <path d="M26 142H1168" stroke="#1D1D26"/>
    <g font-family="Consolas, SFMono-Regular, Menlo, monospace">
      <text x="26" y="158" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">LANGUAGE</text>
      <text x="300" y="158" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">STARS</text>
      <text x="400" y="158" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">FORKS</text>
      <text x="500" y="158" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">PUSHED</text>
      <text x="780" y="158" font-size="7.5" letter-spacing="1.8" fill="#5A5A66">ROLE</text>

      <circle cx="30" cy="174.5" r="3.2" fill="${esc(node.languageColor)}"/>
      <circle cx="30" cy="174.5" r="5.6" fill="none" stroke="${esc(node.languageColor)}" opacity=".28"/>
      <text x="40" y="178" font-size="12" letter-spacing=".6" fill="${C.silver}">${esc(truncate(node.language ? node.language.toUpperCase() : "UNDECLARED", 12, 232, { mono: true, tracking: 0.6 }))}</text>
      <text x="300" y="178" font-size="12" fill="${C.silver}">${fmtNum(node.stars)}</text>
      <text x="400" y="178" font-size="12" fill="${C.silver}">${fmtNum(node.forks)}</text>
      <text x="500" y="178" font-size="11" letter-spacing=".2" fill="#8B97A5">${formatPushed(node.pushedAt)}</text>
      <text x="780" y="178" font-size="11" letter-spacing=".6" fill="#B6203C">IDENTITY / RENDER ENGINE</text>
    </g>
    <rect x="26" y="${CORE_H - 10}" width="180" height="2" fill="url(#nRed)"/>
  `;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CORE_W} ${CORE_H}" width="${CORE_W}" height="${CORE_H}" role="img" aria-labelledby="cTitle cDesc">
  <title id="cTitle">${esc(`CORE SYSTEM — ${node.name}`)}</title>
  <desc id="cDesc">${esc(description)}</desc>
  <defs>${nodeDefs(CORE_W, CORE_H)}</defs>
  <style>${nodeCss}</style>
  <rect width="1200" height="${CORE_H}" fill="${C.void}"/>
  ${body}
</svg>`;
}

/* ------------------------------------------------------------------ */
/* README injection + orphan pruning                                  */
/* ------------------------------------------------------------------ */

function nodeAlt(node) {
  const language = node.language || "no primary language";
  const description = node.description || "No description filed.";
  return `${node.name} — ${language} — ${description}`;
}

function renderNodesHtml(nodes, core) {
  const parts = [];
  for (let i = 0; i < nodes.length; i += 2) {
    const pair = nodes.slice(i, i + 2);
    const align = pair.length === 1 ? "left" : "center";
    const images = pair
      .map(
        (node) =>
          `<a href="${node.htmlUrl}"><img src="assets/nodes/${node.file}" width="50%" alt="${esc(nodeAlt(node))}"></a>`,
      )
      .join("");
    parts.push(`<p align="${align}">${images}</p>`);
  }
  if (core) {
    parts.push(
      `<p align="center"><a href="${core.htmlUrl}"><img src="assets/nodes/core.svg" width="100%" alt="${esc(nodeAlt(core))}"></a></p>`,
    );
  }
  return parts.join("\n");
}

async function injectReadme(nodes, core) {
  const raw = await fs.readFile(README_FILE, "utf8");
  const start = raw.indexOf(NODES_START);
  const end = raw.indexOf(NODES_END);
  if (start === -1 || end === -1 || end < start) {
    throw new Error("README.md is missing the <!-- NODES:START --> / <!-- NODES:END --> markers.");
  }
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const block = [NODES_START, renderNodesHtml(nodes, core).replaceAll("\n", eol), NODES_END].join(eol);
  const next = `${raw.slice(0, start)}${block}${raw.slice(end + NODES_END.length)}`;
  if (next === raw) return false;
  await fs.writeFile(README_FILE, next, "utf8");
  return true;
}

async function pruneNodes(expectedFiles) {
  let existing = [];
  try {
    existing = await fs.readdir(NODES_DIR);
  } catch {
    return [];
  }
  const keep = new Set(expectedFiles);
  const removed = [];
  for (const file of existing) {
    if (!file.endsWith(".svg") || keep.has(file)) continue;
    await fs.unlink(path.join(NODES_DIR, file));
    removed.push(file);
  }
  return removed;
}

/* ------------------------------------------------------------------ */
/* Main                                                               */
/* ------------------------------------------------------------------ */

async function main() {
  await fs.mkdir(ASSETS, { recursive: true });
  await fs.mkdir(NODES_DIR, { recursive: true });
  const previous = await readJson(DATA_FILE);
  let data = null;

  try {
    const user = await fetchGraphQL();
    data = buildPayload(user);
    console.log(`Telemetry refreshed from GraphQL for ${data.login}.`);
  } catch (error) {
    console.warn(`GraphQL unavailable: ${error.message}`);
  }

  if (!data) {
    const rest = await fetchRestRepos().catch((error) => {
      console.warn(`REST fallback failed: ${error.message}`);
      return null;
    });
    if (previous && (rest || previous.nodes?.length)) {
      data = {
        ...previous,
        generatedAt: new Date().toISOString(),
        source: "rest+cache",
        nodes: rest ? rest.nodes : previous.nodes ?? [],
        core: rest ? rest.core : previous.core ?? null,
      };
      data.fingerprint = fingerprintOf(data);
      console.warn("Rendering nodes from REST and telemetry from the cached snapshot.");
    } else if (rest) {
      data = emptyPayload(rest);
      data.fingerprint = fingerprintOf(data);
      console.warn("No cached telemetry: rendering repository nodes only.");
    } else {
      throw new Error("No live telemetry and no cached snapshot to fall back on.");
    }
  }

  if (previous?.fingerprint && previous.fingerprint === data.fingerprint && previous.generatedAt) {
    data.generatedAt = previous.generatedAt;
  }

  const canRenderTelemetry = Boolean(data.weeks?.length && data.languages?.length);
  const writes = [];

  if (canRenderTelemetry) {
    writes.push(fs.writeFile(path.join(ASSETS, "stats.svg"), renderStats(data), "utf8"));
    writes.push(fs.writeFile(path.join(ASSETS, "languages.svg"), renderLanguages(data), "utf8"));
    writes.push(fs.writeFile(path.join(ASSETS, "heatmap.svg"), renderHeatmap(data), "utf8"));
    writes.push(fs.writeFile(DATA_FILE, `${JSON.stringify(data, null, 2)}\n`, "utf8"));
  } else {
    console.warn("Telemetry snapshot is incomplete; keeping the existing data cards.");
  }

  const expected = [];
  data.nodes.forEach((node, index) => {
    expected.push(node.file);
    writes.push(fs.writeFile(path.join(NODES_DIR, node.file), renderNodeCard(node, index), "utf8"));
  });
  if (data.core) {
    expected.push("core.svg");
    writes.push(fs.writeFile(path.join(NODES_DIR, "core.svg"), renderCoreCard(data.core), "utf8"));
  }

  await Promise.all(writes);

  const pruned = await pruneNodes(expected);
  if (pruned.length) console.log(`Pruned orphaned nodes: ${pruned.join(", ")}`);

  const readmeChanged = await injectReadme(data.nodes, data.core);

  console.log(
    [
      `${data.nodes.length} neural nodes`,
      `${data.nodes.filter((node) => node.pinned).length} pinned`,
      readmeChanged ? "README updated" : "README unchanged",
    ].join(" · "),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
