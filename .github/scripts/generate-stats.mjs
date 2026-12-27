import fs from "node:fs";
import path from "node:path";

const TOKEN = process.env.GITHUB_TOKEN;
const USERNAME = process.env.GITHUB_ACTOR || "sunsparks33";

if (!TOKEN) {
  throw new Error("GITHUB_TOKEN is required");
}

const query = `
query($login: String!) {
  user(login: $login) {
    followers { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
      totalCount
      nodes {
        stargazerCount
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
const followers = user.followers.totalCount;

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
    // Allow today to have 0 commits without breaking yesterday's streak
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

const svg = `<svg fill="none" viewBox="0 0 1200 220" width="1200" height="220" xmlns="http://www.w3.org/2000/svg">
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

    <!-- Row 1 -->
    <text x="28" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Contributions (Last Year)</text>
    <text x="28" y="114" fill="#f8fafc" font-family="'Cascadia Code', monospace" font-size="24" font-weight="700">${totalContributions}</text>

    <text x="220" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Current Streak</text>
    <text x="220" y="114" fill="#34d399" font-family="'Cascadia Code', monospace" font-size="24" font-weight="700">${currentStreak}d</text>

    <text x="395" y="88" fill="#94a3b8" font-family="'Segoe UI', Roboto, sans-serif" font-size="13">Longest Streak</text>
    <text x="395" y="114" fill="#818cf8" font-family="'Cascadia Code', monospace" font-size="24" font-weight="700">${longestStreak}d</text>

    <!-- Row 2 -->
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

    <!-- Stacked Progress Bar -->
    <g transform="translate(28, 74)" clip-path="url(#barClip)">
      <rect x="0" y="0" width="500" height="10" fill="#1e293b"/>
      ${barSegments}
    </g>

    <!-- Legend -->
    <g transform="translate(28, 108)">
      ${legendItems}
    </g>
  </g>
</svg>
`;

fs.mkdirSync("dist", { recursive: true });
fs.writeFileSync(path.join("dist", "github-stats.svg"), svg, "utf8");
console.log("Generated dist/github-stats.svg successfully.");
