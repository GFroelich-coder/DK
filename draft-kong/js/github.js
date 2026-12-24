const TOKEN = "dk_github_token";
const OWNER = "dk_github_owner";
const REPO = "dk_github_repo";
const BRANCH = "dk_github_branch";

function migrateGithubToken() {
  const localToken = localStorage.getItem(TOKEN);
  if (!localToken) return;
  if (!sessionStorage.getItem(TOKEN)) sessionStorage.setItem(TOKEN, localToken);
  localStorage.removeItem(TOKEN);
}

export function githubConfig() {
  migrateGithubToken();
  return {
    token: sessionStorage.getItem(TOKEN) || "",
    owner: localStorage.getItem(OWNER) || "GFroelich-coder",
    repo: localStorage.getItem(REPO) || "DK",
    branch: localStorage.getItem(BRANCH) || "main",
  };
}

export function saveGithubConfig({ token, owner, repo, branch }) {
  migrateGithubToken();
  if (token) sessionStorage.setItem(TOKEN, token.trim());
  localStorage.removeItem(TOKEN);
  localStorage.setItem(OWNER, (owner || "GFroelich-coder").trim());
  localStorage.setItem(REPO, (repo || "DK").trim());
  localStorage.setItem(BRANCH, (branch || "main").trim());
}

export function clearGithubToken() {
  sessionStorage.removeItem(TOKEN);
  localStorage.removeItem(TOKEN);
}

export async function commitFile(path, text, message) {
  const config = githubConfig();
  if (!config.token) {
    throw new Error("No GitHub token saved: paste it in Settings above");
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
  else if (current.status === 404) {
    const body = await current.json().catch(() => ({}));
    if (body.message && /branch/i.test(body.message)) throw new Error(`GitHub said 404: ${body.message}`);
  } else if (!current.ok) {
    throw new Error(await githubFailure(current));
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
  if (!response.ok) throw new Error(await githubFailure(response));
  return response.json();
}

async function githubFailure(response) {
  const body = await response.json().catch(() => ({}));
  const detail = typeof body.message === "string" && body.message.trim() ? body.message.trim() : githubFallback(response.status);
  return `GitHub said ${response.status}: ${detail}`;
}

function githubFallback(status) {
  if (status === 401 || status === 403) return "GitHub rejected that token. It needs Contents read and write on this repository.";
  if (status === 409) return "GitHub has a newer copy of that file. Reload this page, then make the edit again.";
  if (status === 404) return "That repository or file was not found. Check the owner, repository, and branch.";
  return "The request failed.";
}

function encodeBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
