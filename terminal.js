// Simulated Kali / Termux shell. Nothing here runs real OS commands or touches the network.
const LAB = {
  "10.10.10.5": { h: "lab-web", p: [[22, "ssh", "OpenSSH 8.9"], [80, "http", "nginx 1.18"], [443, "https", "nginx 1.18"]] },
  "10.10.10.7": { h: "lab-db", p: [[22, "ssh", "OpenSSH 8.9"], [3306, "mysql", "MySQL 5.7"]] },
  "127.0.0.1": { h: "localhost", p: [[8080, "http-alt", "node http server"]] },
};
const GUARD = "[lab-guard] Refused: this simulator only answers for the synthetic lab range 10.10.10.5 / 10.10.10.7 / 127.0.0.1.\nOnly test systems you own or have written permission to assess.";
const PKG = { nmap: "nmap", curl: "curl", git: "git", python: "python", node: "nodejs", ssh: "openssh", nano: "nano", wget: "wget", vim: "vim" };
const HOMES = { kali: "/home/kali", termux: "/data/data/com.termux/files/home" };

function newState(mode) {
  const home = HOMES[mode];
  const fs = {};
  const put = (path, v) => {
    const parts = path.split("/").filter(Boolean), last = parts.pop();
    let n = fs;
    for (const p of parts) n = n[p] = n[p] || {};
    n[last] = v;
  };
  put(home + "/notes.txt", "Welcome!\nTry: ls, cat notes.txt, mkdir lab, nmap 10.10.10.5\n");
  put(home + "/.bashrc", "# shell config\nalias ll='ls -la'\n");
  put(home + "/lab/readme.txt", "Synthetic lab. Targets: 10.10.10.5 (web), 10.10.10.7 (db)\n");
  put("/etc/os-release", mode === "kali" ? 'PRETTY_NAME="Kali GNU/Linux Rolling"\nID=kali\n' : 'PRETTY_NAME="Android (Termux)"\nID=termux\n');
  return { mode, home, cwd: home, fs, inst: new Set(mode === "kali" ? Object.keys(PKG) : []), hist: [], git: { init: false, staged: false, log: [] } };
}

const tok = (s) => (s.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((x) => x.replace(/^["']|["']$/g, ""));
const norm = (S, p) => {
  const base = p.startsWith("/") ? p : p === "~" || p.startsWith("~/") ? S.home + p.slice(1) : S.cwd + "/" + p;
  const r = [];
  for (const x of base.split("/")) { if (!x || x === ".") continue; x === ".." ? r.pop() : r.push(x); }
  return "/" + r.join("/");
};
const node = (S, p) => {
  let n = S.fs;
  for (const x of norm(S, p).split("/").filter(Boolean)) { if (typeof n !== "object" || !(x in n)) return undefined; n = n[x]; }
  return n;
};
const split = (S, p) => { const f = norm(S, p), i = f.lastIndexOf("/"); return [node(S, f.slice(0, i) || "/"), f.slice(i + 1)]; };
const hex = async (algo, text) => [...new Uint8Array(await crypto.subtle.digest(algo, new TextEncoder().encode(text)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const fileText = (S, a, stdin) => { const f = a.find((x) => !x.startsWith("-")); if (!f) return stdin || ""; const n = node(S, f); return typeof n === "string" ? n : null; };

const CMDS = {
  help: ["List commands, or `help <cmd>`", (S, a) => a[0] && CMDS[a[0]] ? a[0] + " - " + CMDS[a[0]][0] : "Commands:\n" + Object.keys(CMDS).join("  ") + "\n\nTip: `mode kali` or `mode termux` switches environment. Output can be piped (| grep, head, wc) and redirected (> file)."],
  pwd: ["Print working directory", (S) => S.cwd],
  ls: ["List files (-a hidden, -l long)", (S, a) => {
    const flags = a.filter((x) => x.startsWith("-")).join(""), p = a.find((x) => !x.startsWith("-")) || ".", n = node(S, p);
    if (n === undefined) return `ls: cannot access '${p}': No such file or directory`;
    if (typeof n === "string") return p;
    const names = Object.keys(n).filter((k) => flags.includes("a") || !k.startsWith(".")).sort();
    const label = (k) => k + (typeof n[k] === "object" ? "/" : "");
    return flags.includes("l") ? names.map((k) => `${typeof n[k] === "object" ? "drwx------" : "-rw-------"} 1 user user ${String(typeof n[k] === "string" ? n[k].length : 4096).padStart(5)} ${label(k)}`).join("\n") : names.map(label).join("  ");
  }],
  cd: ["Change directory", (S, a) => { const p = norm(S, a[0] || "~"), n = node(S, p); if (typeof n !== "object") return `cd: ${a[0]}: ${n === undefined ? "No such file or directory" : "Not a directory"}`; S.cwd = p; return ""; }],
  cat: ["Show a file", (S, a, i) => { const t = fileText(S, a, i); return t === null ? `cat: ${a[0]}: No such file or not a file` : t.replace(/\n$/, ""); }],
  echo: ["Print text", (S, a) => a.join(" ")],
  mkdir: ["Make directory", (S, a) => { const [d, n] = split(S, a[0] || ""); if (!n) return "mkdir: missing operand"; if (typeof d !== "object") return "mkdir: no such parent directory"; if (n in d) return `mkdir: cannot create '${a[0]}': File exists`; d[n] = {}; return ""; }],
  touch: ["Create empty file", (S, a) => { const [d, n] = split(S, a[0] || ""); if (!n) return "touch: missing operand"; if (typeof d !== "object") return "touch: no such directory"; if (!(n in d)) d[n] = ""; return ""; }],
  rm: ["Remove file (-r for folders)", (S, a) => { const p = a.find((x) => !x.startsWith("-")), [d, n] = split(S, p || ""); if (!d || !(n in d)) return `rm: cannot remove '${p}': No such file or directory`; if (typeof d[n] === "object" && !a.includes("-r")) return `rm: cannot remove '${p}': Is a directory (use -r)`; delete d[n]; return ""; }],
  head: ["First lines of a file/pipe", (S, a, i) => { const t = fileText(S, a, i); return t === null ? "head: no such file" : t.split("\n").slice(0, 10).join("\n"); }],
  grep: ["Search text: grep word [file]", (S, a, i) => { const [w, ...r] = a, t = fileText(S, r, i); return t === null ? "grep: no such file" : t.split("\n").filter((l) => l.includes(w)).join("\n"); }],
  wc: ["Count lines (-l) of file/pipe", (S, a, i) => { const t = fileText(S, a, i); return t === null ? "wc: no such file" : String(t.split("\n").filter(Boolean).length); }],
  sort: ["Sort lines", (S, a, i) => { const t = fileText(S, a, i); return t === null ? "sort: no such file" : t.split("\n").sort().join("\n"); }],
  whoami: ["Current user", (S) => (S.mode === "kali" ? "kali" : "u0_a123")],
  id: ["User identity", (S) => (S.mode === "kali" ? "uid=1000(kali) gid=1000(kali) groups=1000(kali),27(sudo)" : "uid=10123(u0_a123) gid=10123(u0_a123)")],
  hostname: ["Host name", (S) => (S.mode === "kali" ? "kali-lab" : "localhost")],
  uname: ["System info (-a)", (S, a) => (S.mode === "kali" ? "Linux kali-lab 6.8.0-kali2-amd64 x86_64 GNU/Linux" : "Linux localhost 5.15.0-android13 aarch64 Android") + (a.includes("-a") ? "" : "")],
  date: ["Current date/time", () => new Date().toString()],
  history: ["Commands typed so far", (S) => S.hist.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join("\n")],
  base64: ["Encode text: base64 text  (-d to decode)", (S, a) => { try { return a[0] === "-d" ? atob(a[1] || "") : btoa(a.join(" ")); } catch { return "base64: invalid input"; } }],
  md5sum: ["MD5 of a file's text", async (S, a) => { const t = fileText(S, a); return t === null ? "md5sum: no such file" : "(md5 unavailable in browser) use sha256sum"; }],
  sha256sum: ["SHA-256 of a file", async (S, a) => { const t = fileText(S, a); return t === null ? "sha256sum: no such file" : (await hex("SHA-256", t)) + "  " + a[0]; }],
  chmod: ["Change permissions (simulated)", (S, a) => (a.length < 2 ? "chmod: missing operand" : "")],
  ip: ["Network interfaces: ip a", (S) => "1: lo: <LOOPBACK,UP> inet 127.0.0.1/8\n2: " + (S.mode === "kali" ? "eth0" : "wlan0") + ": <BROADCAST,UP> inet 10.10.10.2/24 (simulated)"],
  ifconfig: ["Network interfaces", (S) => CMDS.ip[1](S)],
  ss: ["Listening sockets (simulated)", () => "State   Local Address:Port\nLISTEN  127.0.0.1:8080\nLISTEN  0.0.0.0:8022"],
  ping: ["Ping a lab host: ping -c 3 10.10.10.5", (S, a) => { const t = a.filter((x) => !x.startsWith("-")).pop(); return LAB[t] ? [1, 2, 3].map((n) => `64 bytes from ${t}: icmp_seq=${n} ttl=64 time=0.${40 + n * 7} ms`).join("\n") : GUARD; }],
  nmap: ["Port scan (lab only): nmap 10.10.10.5", (S, a) => {
    const t = a.filter((x) => !x.startsWith("-")).pop(), h = LAB[t];
    if (!h) return GUARD;
    return `Starting Nmap 7.94 ( simulated )\nNmap scan report for ${h.h} (${t})\nHost is up (0.0021s latency).\nPORT      STATE SERVICE   VERSION\n` + h.p.map(([p, s, v]) => `${(p + "/tcp").padEnd(9)} open  ${s.padEnd(9)} ${v}`).join("\n") + "\nNmap done: 1 IP address (1 host up) scanned in 1.42 seconds";
  }],
  curl: ["Fetch a lab page: curl 10.10.10.5", (S, a) => { const t = (a.filter((x) => !x.startsWith("-")).pop() || "").replace(/^https?:\/\//, "").split("/")[0]; return t === "10.10.10.5" ? "<html><h1>lab-web</h1><p>Synthetic training page</p></html>" : GUARD; }],
  python: ["Python version", () => "Python 3.12.4"],
  node: ["Node.js version", () => "v22.11.0"],
  ssh: ["SSH client (simulated)", () => GUARD.split("\n")[0].replace("answers for", "connects to")],
  nano: ["Editor (simulated): use echo text > file", () => "nano is simulated here. Use: echo \"hello\" > file.txt"],
  vim: ["Editor (simulated)", () => "vim is simulated here. Use: echo \"hello\" > file.txt"],
  wget: ["Downloader (simulated)", () => GUARD],
  neofetch: ["System summary", (S) => (S.mode === "kali" ? "OS: Kali GNU/Linux Rolling\nShell: bash 5.2\nKernel: 6.8.0-kali2" : "OS: Android (Termux)\nShell: bash 5.2\nPackages: " + S.inst.size + " extra")],
  git: ["Mini git: init, add, commit -m, status, log", (S, a) => {
    const g = S.git, c = a[0];
    if (c === "init") { g.init = true; return `Initialized empty Git repository in ${S.cwd}/.git/`; }
    if (!g.init) return "fatal: not a git repository (run: git init)";
    if (c === "add") { g.staged = true; return ""; }
    if (c === "commit") { if (!g.staged) return "nothing added to commit (run: git add .)"; const m = a[a.indexOf("-m") + 1] || "commit"; g.log.unshift(m); g.staged = false; return `[main ${Math.random().toString(16).slice(2, 9)}] ${m}`; }
    if (c === "status") return "On branch main\n" + (g.staged ? "Changes to be committed." : "nothing to commit, working tree clean");
    if (c === "log") return g.log.length ? g.log.map((m) => "commit  " + m).join("\n") : "fatal: no commits yet";
    return "git: supported here: init, add, commit -m, status, log";
  }],
  pkg: ["Termux packages: pkg update | install <name> | list", (S, a) => pkgCmd(S, a, "pkg")],
  apt: ["Package manager (simulated)", (S, a) => pkgCmd(S, a, "apt")],
  "termux-setup-storage": ["Request storage access (simulated)", (S) => { if (S.mode !== "termux") return "termux-setup-storage: command not found"; S.fs[S.home] ["storage"] = { downloads: {}, shared: {} }; return "Storage ready: ~/storage/downloads created (simulated)."; }],
  "termux-info": ["Termux environment info", (S) => (S.mode === "termux" ? "Termux version: 0.118\nArchitecture: aarch64\nPrefix: /data/data/com.termux/files/usr" : "termux-info: command not found")],
  mode: ["Switch environment: mode kali | mode termux", () => ""],
  clear: ["Clear the screen", () => "\f"],
};

function pkgCmd(S, a, who) {
  const [c, ...names] = a;
  if (who === "pkg" && S.mode === "kali") return "pkg: command not found (this is Termux's tool; on Kali use: sudo apt install <name>)";
  if (who === "apt" && S.mode === "termux" && !c) return "Use: pkg install <name>";
  if (c === "update" || c === "upgrade") return "Reading package lists... Done\nAll packages are up to date (simulated).";
  if (c === "list" || c === "list-installed") return [...S.inst].sort().join("\n") || "(none installed)";
  if (c === "search") return Object.entries(PKG).filter(([k, v]) => !names[0] || k.includes(names[0]) || v.includes(names[0])).map(([k, v]) => v).join("\n");
  if (c === "install") {
    if (!names.length) return "Usage: install <package>";
    return names.map((n) => { const key = Object.keys(PKG).find((k) => PKG[k] === n || k === n); if (!key) return `E: Unable to locate package ${n}`; S.inst.add(key); return `Installing ${n}... done (simulated)`; }).join("\n");
  }
  return `${who}: try update, install <name>, list, search <word>`;
}

export function makeShell(mode = "kali") {
  let S = newState(mode);
  const runOne = async (a, stdin) => {
    let [n, ...r] = a;
    if (n === "sudo") { if (S.mode !== "kali") return "sudo: command not found"; [n, ...r] = r; }
    if (n === "ll") { n = "ls"; r = ["-la", ...r]; }
    if (!n) return "";
    if (n === "mode") { const m = r[0]; if (!HOMES[m]) return "Usage: mode kali | mode termux"; S = newState(m); return "\f" + banner(m); }
    if (!CMDS[n]) return `bash: ${n}: command not found`;
    if (S.mode === "termux" && PKG[n] && !S.inst.has(n)) return `bash: ${n}: command not found\nTry: pkg install ${PKG[n]}`;
    return await CMDS[n][1](S, r, stdin);
  };
  const banner = (m) => (m === "kali" ? "Kali Lab (simulated). Type help. Targets: 10.10.10.5, 10.10.10.7" : "Termux (simulated). Type help. Start with: pkg update");
  return {
    banner: () => banner(S.mode),
    get mode() { return S.mode; },
    prompt: () => (S.mode === "kali" ? `kali@lab:${S.cwd.replace(S.home, "~")}$ ` : `${S.cwd.replace(S.home, "~")} $ `),
    names: () => Object.keys(CMDS),
    async run(line) {
      line = line.trim();
      if (!line) return "";
      S.hist.push(line);
      let redir = null;
      const m = line.match(/^([^>]*?)\s*(>>?)\s*([^\s>"']+)\s*$/);
      if (m) { line = m[1]; redir = [m[2], m[3]]; }
      let data = "";
      for (const seg of line.split("|")) data = String(await runOne(tok(seg.trim()), data));
      if (redir) {
        const [d, n] = split(S, redir[1]);
        if (typeof d !== "object") return `bash: ${redir[1]}: No such file or directory`;
        d[n] = (redir[0] === ">>" && typeof d[n] === "string" ? d[n] : "") + data + "\n";
        return "";
      }
      return data;
    },
  };
}

export function createTerminal() {
  const el = document.createElement("section");
  el.className = "term";
  el.innerHTML = `<div class="term-bar"><b>Terminal</b><span class="muted">Simulated, safe sandbox</span><span class="sp"></span><button class="ghost" data-m="kali">Kali</button><button class="ghost" data-m="termux">Termux</button></div>
<div class="t-out" aria-live="polite"></div><div class="t-row"><span class="t-pr"></span><input autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Terminal input"></div>
<div class="chips"></div>`;
  const out = el.querySelector(".t-out"), inp = el.querySelector("input"), pr = el.querySelector(".t-pr"), chips = el.querySelector(".chips");
  let sh = makeShell("kali");
  const say = (t, cls = "") => { const d = document.createElement("div"); d.className = cls; d.textContent = t; out.append(d); out.scrollTop = out.scrollHeight; };
  const sync = () => { pr.textContent = sh.prompt(); el.querySelectorAll("[data-m]").forEach((b) => b.classList.toggle("on", b.dataset.m === sh.mode)); };
  const samples = { kali: ["help", "ls -la", "cat notes.txt", "nmap 10.10.10.5", "ping -c 3 10.10.10.7", "ip a", "mkdir lab2", "echo hi > a.txt"], termux: ["pkg update", "pkg install git", "termux-setup-storage", "git init", "ls -la", "echo hello > a.txt", "cat a.txt", "pkg install nmap"] };
  const fillChips = () => { chips.innerHTML = samples[sh.mode].map((c) => `<button class="ghost" data-c="${c}">${c}</button>`).join(""); };
  const reset = (m) => { sh = makeShell(m); out.textContent = ""; say(sh.banner(), "muted"); fillChips(); sync(); };
  async function submit(line) {
    say(sh.prompt() + line, "cmd");
    const o = await sh.run(line);
    if (o.startsWith("\f")) { out.textContent = ""; o.slice(1) && say(o.slice(1), "muted"); } else if (o) say(o);
    sync(); fillChips();
  }
  const past = [];
  let idx = 0;
  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter") { const v = inp.value; inp.value = ""; if (v.trim()) { past.push(v); idx = past.length; } submit(v); }
    else if (e.key === "ArrowUp" && past.length) { e.preventDefault(); idx = Math.max(0, idx - 1); inp.value = past[idx]; }
    else if (e.key === "ArrowDown" && past.length) { e.preventDefault(); idx = Math.min(past.length, idx + 1); inp.value = past[idx] || ""; }
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.m) reset(b.dataset.m);
    if (b.dataset.c) { inp.value = b.dataset.c; inp.focus(); }
  });
  reset("kali");
  return { el, setInput(v) { inp.value = v; inp.focus(); }, focus: () => inp.focus() };
}
