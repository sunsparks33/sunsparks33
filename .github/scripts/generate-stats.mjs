import fs from "node:fs";
import path from "node:path";

const TOKEN = process.env.GITHUB_TOKEN;
const USERNAME = process.env.GITHUB_ACTOR || "sunsparks33";

if (!TOKEN) {
  throw new Error("GITHUB_TOKEN is required");
}

const FEATURED_REPOS = [
  "travelo-tech",
  "Major-A-6",
  "bissap-games",
  "Multiple-Window-3D-Scene",
  "Animated-Portfolio",
  "discord-bot",
];

const query = `
query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        name
        description
        stargazerCount
        forkCount
        primaryLanguage {
          name
          color
        }
        languages(first: 6, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node {
              name
              color
            }
          }
        }
      }
    }
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            contributionCount
            date
          }
        }
      }
    }
  }
}
`;

const res = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${TOKEN}`,
    "Content-Type": "application/json",
    "User-Agent": "sunsparks33-stats-generator",
  },
  body: JSON.stringify({ query, variables: { login: USERNAME } }),
});

if (!res.ok) {
  throw new Error(`GitHub GraphQL error: ${res.status} ${await res.text()}`);
}

const json = await res.json();
if (json.errors) {
  throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
}

const user = json.data.user;
const repos = user.repositories.nodes;
const totalRepos = user.repositories.totalCount;
const totalStars = repos.reduce((sum, r) => sum + r.stargazerCount, 0);

const cal = user.contributionsCollection.contributionCalendar;
const totalContributions = cal.totalContributions;
const totalPRs = user.contributionsCollection.totalPullRequestContributions;

// Calculate current & longest streak
const days = cal.weeks.flatMap((w) => w.contributionDays);
let longestStreak = 0;
let runningStreak = 0;
for (const d of days) {
  if (d.contributionCount > 0) {
    runningStreak++;
    if (runningStreak > longestStreak) longestStreak = runningStreak;
  } else {
    runningStreak = 0;
  }
}

let currentStreak = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].contributionCount > 0) {
    currentStreak++;
  } else if (i === days.length - 1) {
    continue;
  } else {
    break;
  }
}

// Aggregate languages
const langMap = new Map();
for (const r of repos) {
  for (const edge of r.languages.edges) {
    const name = edge.node.name;
    const color = edge.node.color || "#94a3b8";
    const prev = langMap.get(name) || { name, color, size: 0 };
    prev.size += edge.size;
    langMap.set(name, prev);
  }
}

const sortedLangs = [...langMap.values()].sort((a, b) => b.size - a.size).slice(0, 6);
const totalLangBytes = sortedLangs.reduce((s, l) => s + l.size, 0) || 1;

// Build stacked progress bar segments (width 500)
const barWidth = 500;
let barX = 0;
const barSegments = sortedLangs
  .map((l) => {
    const w = Math.max(4, (l.size / totalLangBytes) * barWidth);
    const seg = `<rect x="${barX.toFixed(1)}" y="0" width="${w.toFixed(1)}" height="10" fill="${l.color}" />`;
    barX += w;
    return seg;
  })
  .join("\n      ");

// Build 2-column language legend
const legendItems = sortedLangs
  .map((l, idx) => {
    const pct = ((l.size / totalLangBytes) * 100).toFixed(1);
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = col * 255;
    const y = row * 30;
    return `
      <g transform="translate(${x}, ${y})">
        <circle cx="6" cy="6" r="5" fill="${l.color}" />
        <text x="18" y="10" fill="#e2e8f0" font-family="'Segoe UI', Roboto, sans-serif" font-size="13" font-weight="500">${l.name}</text>
        <text x="175" y="10" fill="#94a3b8" font-family="'Cascadia Code', monospace" font-size="12">${pct}%</text>
      </g>`;
  })
  .join("\n");

const statsSvg = `<svg fill="none" viewBox="0 0 1200 220" width="1200" height="220" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="cardBorder" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="50%" stop-color="#38bdf8" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
    <clipPath id="barClip">
      <rect x="0" y="0" width="500" height="10" rx="5"/>
    </clipPath>
  </defs>
  <style>
    @keyframes fadeIn {
      from { opacity: 0; transform: translateY(4px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .card { animation: fadeIn 0.8s ease-out forwards; }
  </style>

  <!-- Left Card: GitHub Metrics -->
  <g class="card">
    <rect x="1" y="1" width="584" height="218" rx="14" fill="#0b1120" stroke="url(#cardBorder)" stroke-width="1.2"/>
    <text x="28" y="38" fill="#38bdf8" font-family="'Segoe UI', Roboto, sans-serif" font-size="17" font-weight="700">GitHub Engineering Metrics</text>
    <line x1="28" y1="52" x2="556" y2="52" stroke="#1e293b" stroke-width="1"/>

    <text x="28" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Contributions (Last Year)</text>
    <text x="28" y="114" fill="#f8fafc" font-family="'Cascadia Code', monospace" font-size="24" font-weight="700">${totalContributions}</text>

    <text x="220" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Current Streak</text>
    <text x="220" y="114" fill="#34d399" font-family="'Cascadia Code', monospace" font-size="24" font-weight="700">${currentStreak}d</text>

    <text x="395" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Longest Streak</text>
    <text x="395" y="114" fill="#818cf8" font-family="'Cascadia Code', monospace" font-size="24" font-weight="700">${longestStreak}d</text>

    <text x="28" y="156" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Public Repos</text>
    <text x="28" y="182" fill="#e2e8f0" font-family="'Cascadia Code', monospace" font-size="20" font-weight="600">${totalRepos}</text>

    <text x="220" y="156" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Total Stars</text>
    <text x="220" y="182" fill="#e2e8f0" font-family="'Cascadia Code', monospace" font-size="20" font-weight="600">${totalStars}</text>

    <text x="395" y="156" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Pull Requests</text>
    <text x="395" y="182" fill="#e2e8f0" font-family="'Cascadia Code', monospace" font-size="20" font-weight="600">${totalPRs}</text>
  </g>

  <!-- Right Card: Top Languages -->
  <g class="card" transform="translate(615, 0)">
    <rect x="1" y="1" width="584" height="218" rx="14" fill="#0b1120" stroke="url(#cardBorder)" stroke-width="1.2"/>
    <text x="28" y="38" fill="#38bdf8" font-family="'Segoe UI', Roboto, sans-serif" font-size="17" font-weight="700">Most Used Languages</text>
    <line x1="28" y1="52" x2="556" y2="52" stroke="#1e293b" stroke-width="1"/>

    <g transform="translate(28, 74)" clip-path="url(#barClip)">
      <rect x="0" y="0" width="500" height="10" fill="#1e293b"/>
      ${barSegments}
    </g>

    <g transform="translate(28, 108)">
      ${legendItems}
    </g>
  </g>
</svg>
`;

fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync(path.join("dist", "github-stats.svg"), statsSvg, "utf8");

function escapeXml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function wrapText(text, maxChars = 48) {
  const words = (text || "Open-source project").split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    if ((line + " " + w).trim().length > maxChars) {
      if (line) lines.push(line);
      line = w;
    } else {
      line = (line + " " + w).trim();
    }
    if (lines.length === 2) break;
  }
  if (line && lines.length < 2) lines.push(line);
  if (lines.length === 2 && words.join(" ").length > lines.join(" ").length) {
    lines[1] = lines[1].slice(0, Math.max(0, maxChars - 3)) + "...";
  }
  return lines;
}

const repoMap = new Map(repos.map((r) => [r.name, r]));

for (const repoName of FEATURED_REPOS) {
  const r = repoMap.get(repoName);
  if (!r) continue;
  const langName = r.primaryLanguage?.name || "TypeScript";
  const langColor = r.primaryLanguage?.color || "#38bdf8";
  const descLines = wrapText(r.description, 46);

  const cardSvg = `<svg fill="none" viewBox="0 0 460 148" width="460" height="148" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="rb" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="50%" stop-color="#38bdf8" stop-opacity="0.55"/>
      <stop offset="100%" stop-color="#818cf8" stop-opacity="0.45"/>
    </linearGradient>
    <linearGradient id="topGlow" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="100%" stop-color="#818cf8"/>
    </linearGradient>
  </defs>
  <style>
    @keyframes shimmer {
      0%, 100% { opacity: 0.45; }
      50% { opacity: 0.95; }
    }
    .accent { animation: shimmer 4s ease-in-out infinite; }
  </style>

  <rect x="1" y="1" width="458" height="146" rx="12" fill="#0b1120" stroke="url(#rb)" stroke-width="1.2"/>
  <rect class="accent" x="22" y="1" width="90" height="2.5" rx="1.25" fill="url(#topGlow)"/>

  <!-- Repo Icon + Name -->
  <g transform="translate(22, 24)">
    <path d="M2 2.5A2.5 2.5 0 0 1 4.5 0h8.75a.75.75 0 0 1 .75.75v12.5a.75.75 0 0 1-.75.75h-2.5a.75.75 0 0 1 0-1.5h1.75v-2h-8a1 1 0 0 0-.714 1.7.75.75 0 1 1-1.072 1.05A2.495 2.495 0 0 1 2 11.5Zm10.5-1h-8a1 1 0 0 0-1 1v6.708A2.486 2.486 0 0 1 4.5 9h8ZM5 12.25a.25.25 0 0 1 .25-.25h3.5a.25.25 0 0 1 .25.25v3.25a.25.25 0 0 1-.4.2l-1.45-1.087a.249.249 0 0 0-.3 0L5.4 15.7a.25.25 0 0 1-.4-.2Z" fill="#38bdf8"/>
    <text x="24" y="13" fill="#f8fafc" font-family="'Segoe UI', Roboto, sans-serif" font-size="16" font-weight="700">${escapeXml(r.name)}</text>
  </g>

  <!-- Public Pill -->
  <rect x="382" y="21" width="56" height="20" rx="10" fill="#0f172a" stroke="#1e293b" stroke-width="1"/>
  <text x="410" y="35" text-anchor="middle" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="11" font-weight="500">Public</text>

  <!-- Description -->
  <text x="22" y="68" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">${escapeXml(descLines[0] || "")}</text>
  <text x="22" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">${escapeXml(descLines[1] || "")}</text>

  <!-- Footer: Language + Stars + Forks -->
  <circle cx="28" cy="122" r="5" fill="${langColor}"/>
  <text x="40" y="126" fill="#cbd5e1" font-family="'Segoe UI', Roboto, sans-serif" font-size="12.5" font-weight="500">${escapeXml(langName)}</text>

  <text x="350" y="126" fill="#94a3b8" font-family="'Cascadia Code', monospace" font-size="12">★ ${r.stargazerCount}</text>
  <text x="402" y="126" fill="#94a3b8" font-family="'Cascadia Code', monospace" font-size="12">⑂ ${r.forkCount}</text>
</svg>
`;
  fs.writeFileSync(path.join("dist", `repo-${repoName}.svg`), cardSvg, "utf8");
}

console.log("Generated github-stats.svg and featured repo cards successfully.");

// --- WakaTime Coding Activity SVG ---
const WAKATIME_API_KEY = process.env.WAKATIME_API_KEY;
if (WAKATIME_API_KEY) {
  try {
    const auth = Buffer.from(WAKATIME_API_KEY).toString("base64");
    const wRes = await fetch("https://wakatime.com/api/v1/users/current/stats/last_7_days", {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (wRes.ok) {
      const wJson = await wRes.json();
      const d = wJson.data || {};
      const totalTime = d.human_readable_total || "0 secs";
      const dailyAvg = d.human_readable_daily_average || "0 secs";
      const langs = (d.languages || []).slice(0, 5);
      const topEditor = (d.editors && d.editors[0]?.name) || "VS Code";

      const rows = langs.length
        ? langs
            .map((l, i) => {
              const y = 96 + i * 24;
              const barW = Math.max(8, Math.round((l.percent / 100) * 340));
              return `
    <text x="28" y="${y}" fill="#e2e8f0" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">${escapeXml(l.name)}</text>
    <rect x="165" y="${y - 10}" width="340" height="8" rx="4" fill="#1e293b"/>
    <rect x="165" y="${y - 10}" width="${barW}" height="8" rx="4" fill="#38bdf8"/>
    <text x="520" y="${y}" fill="#94a3b8" font-family="'Cascadia Code', monospace" font-size="12">${l.percent.toFixed(1)}%</text>`;
            })
            .join("\n")
        : `<text x="28" y="128" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">No coding activity recorded in the last 7 days yet.</text>`;

      const wakaSvg = `<svg fill="none" viewBox="0 0 1200 230" width="1200" height="230" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wBorder" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#1e293b"/>
      <stop offset="50%" stop-color="#34d399" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect x="1" y="1" width="1198" height="228" rx="14" fill="#0b1120" stroke="url(#wBorder)" stroke-width="1.2"/>
  <text x="28" y="38" fill="#34d399" font-family="'Segoe UI', Roboto, sans-serif" font-size="17" font-weight="700">WakaTime Coding Activity (Last 7 Days)</text>
  <text x="1172" y="38" text-anchor="end" fill="#64748b" font-family="'Cascadia Code', monospace" font-size="12">Editor: ${escapeXml(topEditor)}</text>
  <line x1="28" y1="54" x2="1172" y2="54" stroke="#1e293b" stroke-width="1"/>

  <!-- Left Summary -->
  <text x="28" y="96" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Total Coding Time</text>
  <text x="28" y="126" fill="#f8fafc" font-family="'Cascadia Code', monospace" font-size="24" font-weight="700">${escapeXml(totalTime)}</text>

  <text x="28" y="168" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Daily Average</text>
  <text x="28" y="196" fill="#38bdf8" font-family="'Cascadia Code', monospace" font-size="20" font-weight="600">${escapeXml(dailyAvg)}</text>

  <!-- Right Language Breakdown -->
  <g transform="translate(560, 0)">
    ${rows}
  </g>
</svg>
`;
      fs.writeFileSync(path.join("dist", "wakatime-stats.svg"), wakaSvg, "utf8");
      console.log("Generated dist/wakatime-stats.svg successfully.");
    } else {
      console.warn(`WakaTime API returned ${wRes.status}`);
    }
  } catch (err) {
    console.warn("WakaTime generation failed:", err.message);
  }
}

// --- Spotify Now Playing SVG (runs once SPOTIFY_REFRESH_TOKEN is configured) ---
const SPOTIFY_CLIENT_ID = process.env.SPOTIFY_CLIENT_ID;
const SPOTIFY_CLIENT_SECRET = process.env.SPOTIFY_CLIENT_SECRET;
const SPOTIFY_REFRESH_TOKEN = process.env.SPOTIFY_REFRESH_TOKEN;

if (SPOTIFY_CLIENT_ID && SPOTIFY_CLIENT_SECRET && SPOTIFY_REFRESH_TOKEN) {
  try {
    const basic = Buffer.from(`${SPOTIFY_CLIENT_ID}:${SPOTIFY_CLIENT_SECRET}`).toString("base64");
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: {
        Authorization: `Basic ${basic}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: SPOTIFY_REFRESH_TOKEN,
      }),
    });
    if (tokenRes.ok) {
      const { access_token } = await tokenRes.json();
      let track = null;
      let isPlaying = false;

      const npRes = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
        headers: { Authorization: `Bearer ${access_token}` },
      });
      if (npRes.status === 200) {
        const np = await npRes.json();
        if (np && np.item) {
          track = np.item;
          isPlaying = Boolean(np.is_playing);
        }
      }
      if (!track) {
        const rpRes = await fetch("https://api.spotify.com/v1/me/player/recently-played?limit=1", {
          headers: { Authorization: `Bearer ${access_token}` },
        });
        if (rpRes.ok) {
          const rp = await rpRes.json();
          if (rp.items && rp.items[0]?.track) track = rp.items[0].track;
        }
      }

      const title = track ? track.name : "Not Playing";
      const artist = track ? track.artists.map((a) => a.name).join(", ") : "Spotify";
      const statusLabel = isPlaying ? "NOW PLAYING ON SPOTIFY" : "RECENTLY PLAYED ON SPOTIFY";

      const spotifySvg = `<svg fill="none" viewBox="0 0 1200 110" width="1200" height="110" xmlns="http://www.w3.org/2000/svg">
  <style>
    @keyframes eq1 { 0%,100%{height:8px;y:52px} 50%{height:26px;y:34px} }
    @keyframes eq2 { 0%,100%{height:22px;y:38px} 50%{height:10px;y:50px} }
    @keyframes eq3 { 0%,100%{height:14px;y:46px} 50%{height:28px;y:32px} }
    .b1{animation:eq1 0.9s ease-in-out infinite}
    .b2{animation:eq2 0.7s ease-in-out infinite}
    .b3{animation:eq3 1.1s ease-in-out infinite}
  </style>
  <rect x="1" y="1" width="1198" height="108" rx="14" fill="#0b1120" stroke="#1e293b" stroke-width="1.2"/>
  <circle cx="46" cy="55" r="22" fill="#1DB954" fill-opacity="0.15"/>
  <rect class="b1" x="35" y="44" width="4" height="16" rx="2" fill="#1DB954"/>
  <rect class="b2" x="44" y="38" width="4" height="22" rx="2" fill="#1DB954"/>
  <rect class="b3" x="53" y="42" width="4" height="18" rx="2" fill="#1DB954"/>

  <text x="88" y="36" fill="#1DB954" font-family="'Cascadia Code', monospace" font-size="11.5" font-weight="600" letter-spacing="0.8">${statusLabel}</text>
  <text x="88" y="64" fill="#f8fafc" font-family="'Segoe UI', Roboto, sans-serif" font-size="20" font-weight="700">${escapeXml(title)}</text>
  <text x="88" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="14">${escapeXml(artist)}</text>
</svg>
`;
      fs.writeFileSync(path.join("dist", "spotify-now-playing.svg"), spotifySvg, "utf8");
      console.log("Generated dist/spotify-now-playing.svg successfully.");
    }
  } catch (err) {
    console.warn("Spotify generation failed:", err.message);
  }
}
