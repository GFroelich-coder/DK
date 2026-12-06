const TOKEN = "dk_github_token";
const OWNER = "dk_github_owner";
const REPO = "dk_github_repo";
const BRANCH = "dk_github_branch";

export function githubConfig() {
  return {
    token: localStorage.getItem(TOKEN) || "",
    owner: localStorage.getItem(OWNER) || "GFroelich-coder",
    repo: localStorage.getItem(REPO) || "DK",
    branch: localStorage.getItem(BRANCH) || "main",
  };
}

export function saveGithubConfig({ token, owner, repo, branch }) {
  if (token) localStorage.setItem(TOKEN, token.trim());
  localStorage.setItem(OWNER, (owner || "GFroelich-coder").trim());
  localStorage.setItem(REPO, (repo || "DK").trim());
  localStorage.setItem(BRANCH, (branch || "main").trim());
}

export function clearGithubToken() {
  localStorage.removeItem(TOKEN);
}

export async function commitFile(path, text, message) {
  const config = githubConfig();
  if (!config.token) {
    throw new Error("Paste a GitHub token before saving. It stays in this browser only.");
  }
  const url = `https://api.github.com/repos/${encodeURIComponent(config.owner)}/${encodeURIComponent(config.repo)}/contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  const headers = {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${config.token}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
  };
  const current = await fetch(`${url}?ref=${encodeURIComponent(config.branch)}`, { headers });
  let sha;
  if (current.status === 200) sha = (await current.json()).sha;
  else if (current.status === 401) throw new Error("GitHub rejected that token. It needs Contents read and write on this one repository.");
  else if (current.status === 404) {
    const body = await current.json().catch(() => ({}));
    if (body.message && /branch/i.test(body.message)) throw new Error(`Branch ${config.branch} was not found.`);
  } else if (!current.ok && current.status !== 404) {
    throw new Error(await friendly(current));
  }
  const response = await fetch(url, {
    method: "PUT",
    headers,
    body: JSON.stringify({
      message,
      content: encodeBase64(text),
      branch: config.branch,
      sha,
    }),
  });
  if (response.status === 409) {
    throw new Error("GitHub has a newer copy of that file. Reload this page, then make the edit again.");
  }
  if (response.status === 401 || response.status === 403) {
    throw new Error("GitHub rejected that token. Create a fine-grained token with Contents read and write on this repo only.");
  }
  if (!response.ok) throw new Error(await friendly(response));
  return response.json();
}

async function friendly(response) {
  const body = await response.json().catch(() => ({}));
  if (response.status === 404) return "That repository or file was not found. Check the owner, repository, and branch.";
  return body.message || `GitHub returned ${response.status}.`;
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
