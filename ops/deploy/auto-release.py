#!/usr/bin/env python3
"""Pull one CI-approved application revision. Installed config/compose remain authoritative."""
import argparse
import contextlib
import datetime
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

REPO = "logen007/luatvietduc"
BRANCH = "feat/platform-cms-bootstrap"
WORKFLOW = ".github/workflows/platform-foundation.yml"
PRESENTATION_BRANCH = "release/presentation"
PRESENTATION_WORKFLOW = ".github/workflows/presentation-release.yml"
IMAGE = "luatvietduc-web:"
CANDIDATE = "lvd-auto-check"
NEXT_START = ["npx", "next", "start", "--hostname", "0.0.0.0"]
REVISION_FILES = ["admin-theme.css", "customer-chat.css", "specialist-inbox.css", "design-system.css", "live.css", "editorial-ui.css", "live-bridge.js", "editorial-ui.js", "legal-runtime.js"]
SCHEMA_FILES = {"apps/cms/src/payload.config.ts", "apps/cms/src/modules/identity/users.ts", "apps/cms/src/modules/content/articles.ts", "apps/cms/src/modules/content/audit.ts", "apps/cms/src/modules/settings/config.ts"}

FAST_CONTENT = ['content/'+name+'.json' for name in ['common','home','library','news','account','information','contact']] + ['media/benefits/clarity.webp','media/benefits/specialist.webp','media/benefits/records.webp']
FAST_PUBLIC = REVISION_FILES + ['social-icons.json','frontend.html','release.json'] + FAST_CONTENT
FAST_SOURCE_PUBLIC = REVISION_FILES + ['social-icons.json'] + FAST_CONTENT
FAST_INPUTS = ['apps/cms/src/modules/content/article-editor.css','apps/cms/src/app/(payload)/admin-custom.css','apps/cms/src/app/(payload)/admin-dashboard.css','index.html','apps/cms/src/presentation','apps/cms/src/modules/shared/site-version.json','apps/cms/src/modules/shared/navigation.json','apps/cms/src/modules/shared/locale/de.json','apps/cms/src/modules/shared/presentation-version.mjs','apps/cms/src/modules/shared/public-copy.mjs'] + ['apps/cms/scripts/' + name for name in ['prepare-fast-release.mjs','frontend-shell.mjs','assemble-presentation.mjs','locale-build.mjs']] + ['apps/cms/public/' + name for name in FAST_SOURCE_PUBLIC]

def presentation_only(paths):
    changed = [p for p in paths if not p.endswith('.md')]
    return bool(changed) and all(p.startswith(('apps/cms/src/presentation/editorial-ui-css/','apps/cms/src/presentation/editorial-ui-js/','apps/cms/src/presentation/live-css/','apps/cms/src/presentation/legal-runtime-js/')) or p in {'apps/cms/src/modules/content/article-editor.css','apps/cms/src/app/(payload)/admin-custom.css','apps/cms/src/app/(payload)/admin-dashboard.css','apps/cms/src/modules/shared/site-version.json'} or p in {'apps/cms/public/'+name for name in FAST_SOURCE_PUBLIC} for p in changed)


class ReleaseError(Exception):
    pass


class APIBackoff(ReleaseError):
    def __init__(self, message, seconds=30):
        super().__init__(message)
        self.seconds = max(5, seconds)


def require(condition, message):
    if not condition:
        raise ReleaseError(message)


def valid_sha(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{40}", value) is not None


def valid_tag(value):
    return isinstance(value, str) and re.fullmatch(r"[0-9a-f]{7,40}", value) is not None


def digest(data):
    return hashlib.sha256(data).hexdigest()


def config_checked(data):
    require(data.get("repo_full_name") == REPO and data.get("repo_url") == f"https://github.com/{REPO}.git", "Unapproved repository")
    require(data.get("branch") == BRANCH and data.get("workflow_path") == WORKFLOW, "Unapproved branch/workflow")
    require(data.get("app_url") == "https://luatvietduc.com", "Unapproved public origin")
    require(valid_sha(data.get("initial_sha")) and valid_tag(data.get("initial_release")), "Invalid initial revision/tag")
    require(re.fullmatch(r"[0-9a-f]{64}", data.get("font_sha256", "")), "Missing font checksum")
    for key in ["state_dir", "compose_file", "env_file", "backup_script", "font_file"]:
        require(Path(data.get(key, "")).is_absolute(), f"{key} must be absolute")
    policies = data.get("policy_hashes", {})
    require(all(p in policies for p in [WORKFLOW, "ops/deploy/compose.yml", "ops/deploy/auto-release.py", "ops/deploy/Dockerfile"]), "Approved policy hashes required")
    for path, value in policies.items():
        require(not Path(path).is_absolute() and ".." not in Path(path).parts and re.fullmatch(r"[0-9a-f]{64}", value), "Invalid policy hash")
    if data.get("independent_presentation"):
        require(all(path in policies for path in (PRESENTATION_WORKFLOW, "ops/deploy/presentation_overlay.py")),
                "Independent presentation policy hashes required")
    data["poll_seconds"] = max(5, int(data.get("poll_seconds", 5)))
    return data


def classify(paths):
    if any(p.startswith("apps/cms/src/migrations/") or p in SCHEMA_FILES or p.endswith(("/collection.ts", "/schema.ts")) for p in paths):
        raise ReleaseError("Schema/migration change requires manual release")
    def runtime(path):
        if path.endswith(".md") or path.startswith(("apps/cms/test/", "apps/cms/tests/")) or re.search(r"(?:^|/)(?:test[^/]*\.[cm]?[jt]s|[^/]+\.test\.[cm]?[jt]s)$", path):
            return False
        return path in {"index.html", ".dockerignore", "ops/deploy/Dockerfile"} or path.startswith(("assets/", "apps/cms/"))
    return any(runtime(p) for p in paths)


def run(args, env=None):
    result = subprocess.run(args, env=env, capture_output=True, text=True, timeout=1800)
    require(result.returncode == 0, f"{args[0]} command failed (exit {result.returncode})")
    return result.stdout.strip()


def fetch(url):
    headers = {"User-Agent": "luatvietduc-release/1", "Accept": "application/vnd.github+json", "Cache-Control": "no-cache"}
    # Root-only, repository-scoped read token. Never stored in Git or public config.
    if urllib.parse.urlsplit(url).hostname == 'api.github.com':
        token_file = Path('/etc/luatvietduc-deploy/github-read-token')
        if token_file.exists():
            trusted_file(token_file)
            require(token_file.stat().st_mode & 0o077 == 0, 'GitHub token file must be private')
            token = token_file.read_text().strip()
            require(re.fullmatch(r'github_pat_[A-Za-z0-9_]{30,240}',token), 'Invalid GitHub read token format')
            headers['Authorization'] = 'Bearer ' + token
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=15) as response:
            body = response.read(8 * 1024 * 1024 + 1)
            require(len(body) <= 8 * 1024 * 1024, "HTTP response too large")
            return body
    except urllib.error.HTTPError as error:
        if error.code in (403, 429):
            delay = max(int(error.headers.get("Retry-After", "180")) if error.headers.get("Retry-After", "180").isdigit() else 180,
                        int(error.headers.get("X-RateLimit-Reset", "0")) - int(time.time()))
            raise APIBackoff(f"GitHub API rate/access response {error.code}", delay) from error
        raise ReleaseError(f"HTTP response {error.code}") from error


def ci_identity(item, sha, branch=BRANCH, workflow=WORKFLOW):
    return (item.get("repository", {}).get("full_name") == REPO and item.get("head_repository", {}).get("full_name") == REPO
            and item.get("head_sha") == sha and item.get("head_branch") == branch and item.get("event") == "push" and item.get("path") == workflow)


def ci_success(sha, get=fetch, require_full=False, presentation=False):
    base = f"https://api.github.com/repos/{REPO}/actions"
    query = urllib.parse.urlencode({"branch": BRANCH, "event": "push", "head_sha": sha, "per_page": 100})
    listing = json.loads(get(f"{base}/workflows/platform-foundation.yml/runs?{query}"))
    runs = [item for item in listing.get("workflow_runs", []) if ci_identity(item, sha)]
    if not runs:
        raise APIBackoff("Exact push workflow run not available", 5 if presentation else 30)
    selected = max(runs, key=lambda item: (int(item["run_number"]), int(item["id"])))
    latest = json.loads(get(f"{base}/runs/{int(selected['id'])}"))
    require(ci_identity(latest, sha) and latest.get("id") == selected["id"], "CI run identity mismatch")
    require(int(latest.get("run_attempt", 0)) >= int(selected.get("run_attempt", 1)), "CI attempt moved backwards")
    if presentation:
        require(latest.get('conclusion')!='cancelled','Cancelled presentation run')
        jobs = json.loads(get(f"{base}/runs/{int(selected['id'])}/attempts/{int(latest['run_attempt'])}/jobs?per_page=100")).get('jobs',[])
        for name in ['presentation-checks','deploy-tool-checks']:
            matches=[job for job in jobs if job.get('name')==name]
            if not matches or matches[-1].get('status')!='completed':
                raise APIBackoff('Presentation checks are pending',5)
            require(matches[-1].get('conclusion')=='success','Presentation check failed: '+name)
        return latest['id'],latest['run_attempt']
    if latest.get("status") != "completed":
        raise APIBackoff("Latest CI attempt is pending")
    require(latest.get("conclusion") == "success", "Latest CI attempt did not succeed")
    if require_full:
        jobs = json.loads(get(f"{base}/runs/{int(selected['id'])}/jobs?per_page=100")).get('jobs',[])
        require(any(job.get('name')=='cms-checks' and job.get('conclusion')=='success' for job in jobs),'Full application checks required')
    return latest["id"], latest["run_attempt"]


def presentation_ci_success(sha, get=fetch):
    query = urllib.parse.urlencode({"branch": PRESENTATION_BRANCH, "event": "push",
                                    "head_sha": sha, "per_page": 100})
    base = f"https://api.github.com/repos/{REPO}/actions"
    runs = json.loads(get(f"{base}/workflows/presentation-release.yml/runs?{query}"))["workflow_runs"]
    matching = [run for run in runs if ci_identity(run, sha, PRESENTATION_BRANCH, PRESENTATION_WORKFLOW)]
    if not matching:
        raise APIBackoff("Independent presentation checks unavailable", 30)
    latest = max(matching, key=lambda run: run["id"])
    if latest["status"] != "completed":
        raise APIBackoff("Independent presentation checks pending", 30)
    require(latest["conclusion"] == "success", "Independent presentation checks failed")


def load_json(path, default=None):
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text())
    except (ValueError, OSError) as error:
        raise ReleaseError(f"Cannot read {path.name}") from error


def atomic_json(path, data):
    temporary = path.with_suffix(".tmp")
    with temporary.open("w") as output:
        json.dump(data, output, indent=2)
        output.write("\n")
        output.flush()
        os.fsync(output.fileno())
    temporary.chmod(0o600)
    temporary.replace(path)


def trusted_file(path):
    path = Path(path)
    require(path.is_file() and not path.is_symlink(), f"Missing trusted file: {path}")
    status = path.stat()
    require(status.st_uid == 0 and not status.st_mode & 0o022, f"Unsafe ownership/permissions: {path}")


class Engine:
    def __init__(self, config, command=run, get=fetch, pause=time.sleep):
        self.c, self.run, self.get, self.pause = config, command, get, pause
        self.state_dir = Path(config["state_dir"])
        self.mirror = self.state_dir / "repository.git"
        self.env = dict(os.environ)
        self.env.update({"GIT_TERMINAL_PROMPT": "0", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null"})
        self.state_path, self.retry_path = self.state_dir / "state.json", self.state_dir / "retry.json"

    def git(self, *args):
        return self.run(["git", "--git-dir", str(self.mirror), *args], env=self.env)

    def head(self):
        if not self.mirror.exists():
            self.run(["git", "clone", "--mirror", self.c["repo_url"], str(self.mirror)], env=self.env)
        require(self.git("remote", "get-url", "origin") == self.c["repo_url"], "Mirror origin changed")
        self.git("fetch", "--prune", "origin", f"+refs/heads/{BRANCH}:refs/heads/{BRANCH}")
        sha = self.git("rev-parse", f"refs/heads/{BRANCH}^{{commit}}")
        require(valid_sha(sha), "Invalid fetched revision")
        return sha

    def verify_candidate_head(self, sha):
        # A newer push must not throw away an already verified immutable build.
        # Force-push/divergence still blocks promotion; exact SHA gates stay intact.
        head = self.head()
        if head != sha:
            self.git("merge-base", "--is-ancestor", sha, head)

    def ready_ancestor(self, head, current):
        # Coalesce waiting commits, but allow the latest successful ancestor to
        # finish while the new head is still in CI. Never deploy an unchecked SHA.
        query = urllib.parse.urlencode({"branch": BRANCH,"event":"push","status":"completed","per_page":20})
        listing = json.loads(self.get(f"https://api.github.com/repos/{REPO}/actions/workflows/platform-foundation.yml/runs?{query}"))
        failed = load_json(self.retry_path,{}).get('failed_sha')
        runs = sorted(listing.get("workflow_runs",[]),key=lambda item:(int(item.get("run_number",0)),int(item.get("id",0))),reverse=True)
        for item in runs:
            sha = item.get("head_sha")
            if not valid_sha(sha) or sha in (head,current["current_sha"],failed) or item.get("conclusion")!="success" or not ci_identity(item,sha):
                continue
            try:
                self.git("merge-base","--is-ancestor",current["current_sha"],sha)
                self.git("merge-base","--is-ancestor",sha,head)
                self.policies(sha)
                paths = self.git("diff","--name-only","--no-renames",current["current_sha"],sha).splitlines()
                if not classify(paths):continue
                fast = bool(current.get("backend_sha") and presentation_only(paths))
                ci_success(sha,self.get,require_full=not fast,presentation=fast)
                return sha,fast
            except (ReleaseError,subprocess.SubprocessError):
                continue
        return None

    def compose(self, release, *args):
        require(valid_tag(release), "Invalid release tag")
        env = dict(self.env, RELEASE=release)
        return self.run(["docker", "compose", "--project-name", "luatvietduc", "--env-file", self.c["env_file"], "--file", self.c["compose_file"], *args], env=env)

    def revision(self, sha, files=None):
        result = hashlib.sha256()
        for name in REVISION_FILES if files is None else files:
            # git output is UTF-8 source. Preserve trailing newlines for the revision hash.
            content = subprocess.run(["git", "--git-dir", str(self.mirror), "show", f"{sha}:apps/cms/public/{name}"], env=self.env, capture_output=True, check=True).stdout
            result.update(name.encode())
            result.update(content)
        return result.hexdigest()[:12]

    def policies(self, sha):
        for path, expected in self.c["policy_hashes"].items():
            actual = subprocess.run(["git", "--git-dir", str(self.mirror), "show", f"{sha}:{path}"], env=self.env, capture_output=True, check=True).stdout
            require(digest(actual) == expected, f"Policy changed; refresh bootstrap approval: {path}")

    def inspect_web(self, release):
        container = self.compose(release, "ps", "--quiet", "web")
        require(bool(container) and "\n" not in container, "Expected exactly one web container")
        info = json.loads(self.run(["docker", "inspect", container], env=self.env))[0]
        require(info["Config"]["Image"] == IMAGE + release, "Running web differs from last successful release")
        return info["Image"]

    def cleanup_candidate(self):
        # Listing first avoids treating a nonexistent container as a deployment failure.
        found = self.run(["docker", "ps", "--all", "--quiet", "--filter", f"name=^/{CANDIDATE}$"], env=self.env)
        if found:
            info = json.loads(self.run(["docker", "inspect", CANDIDATE], env=self.env))[0]
            require(info["Config"].get("Labels", {}).get("lvd.auto-release") == "true", "Candidate name belongs to another container")
            self.run(["docker", "rm", "--force", CANDIDATE], env=self.env)

    def probe(self, origin, sha, revision, full=True, require_commit=True):
        deadline, last = time.monotonic() + 120, None
        while time.monotonic() < deadline:
            try:
                require(json.loads(self.get(origin + "/health/ready"))["status"] == "ready", "Application not ready")
                if require_commit:
                    require(json.loads(self.get(origin + "/release.json"))["commit"] == sha, "Wrong served commit")
                if full:
                    home = self.get(origin + "/").decode()
                    for asset in ["editorial-ui.js", "editorial-ui.css"]:
                        match = re.search(r'[\"\'](/' + re.escape(asset) + r'\?v=([a-f0-9]{12}))[\"\']', home)
                        asset_revision = self.revision(sha, [asset])
                        # Both legacy shared revisions and per-file cache keys are valid.
                        require(match is not None and match[2] in {revision, asset_revision}, "Wrong frontend revision")
                        body = self.get(origin + match[1])
                        require(len(body) > 100, "Missing frontend asset")
                        require(digest(asset.encode() + body)[:12] == asset_revision, "Wrong frontend asset content")
                    require(digest(self.get(origin + "/fonts/Articulat-web.woff2")) == self.c["font_sha256"], "Wrong licensed font")
                    self.get(origin + "/tai-khoan")
                    self.get(origin + "/tro-chuyen")
                return
            except Exception as error:
                last = error
                self.pause(3)
        raise ReleaseError(f"Health verification failed at {origin}: {last}")

    def web_container(self, current):
        self.inspect_web(current['current_release'])
        container = self.compose(current['current_release'], 'ps', '--quiet', 'web')
        require(bool(container) and '\n' not in container, 'Expected one application container')
        return container

    def install_presentation(self, container, public, sha):
        target = '/tmp/lvd-presentation'
        self.run(['docker','exec','--user','0',container,'mkdir','-p',target], env=self.env)
        self.run(['docker','cp',str(public) + '/.',container + ':' + target], env=self.env)
        return self.run(['docker','exec','--user','0',container,'node','scripts/activate-presentation.mjs','activate',target,sha], env=self.env)

    def activate_presentation(self, sha, current, presentation_sha=None):
        container = self.web_container(current)
        backend = current.get('backend_sha',current['current_sha'])
        # Only images with the reviewed pointer-switch helper can take the fast path.
        self.run(['docker','exec',container,'test','-L','/app/public'], env=self.env)
        previous = None
        package = self.state_dir / 'presentation-packages' / sha
        try:
            with tempfile.TemporaryDirectory(prefix='presentation-',dir=self.state_dir) as directory:
                staging = Path(directory)
                archive = staging / 'source.tar'
                self.git('archive','--format=tar','--output=' + str(archive),sha,*FAST_INPUTS)
                with tarfile.open(archive) as source:
                    for member in source.getmembers():
                        require(not Path(member.name).is_absolute() and '..' not in Path(member.name).parts and (member.isfile() or member.isdir()),'Unsafe presentation archive')
                    source.extractall(staging)
                archive.unlink()
                self.run(['docker','run','--rm','--network','none','--user','0','--entrypoint','node','--volume',str(staging)+':/stage:rw',IMAGE+current['current_release'],'/stage/apps/cms/scripts/prepare-fast-release.mjs'],env=self.env)
                public = staging / 'apps/cms/public'
                version = json.loads((staging/'apps/cms/src/modules/shared/site-version.json').read_text())['version']
                require(re.fullmatch(r'\d{2}\.\d{2}\.\d{2}',version),'Invalid release version')
                manifest = {'commit':sha,'backend_commit':backend,'version':version,'lane':'presentation'}
                if presentation_sha:
                    manifest.update(application_commit=current.get('application_sha', current['current_sha']), presentation_commit=presentation_sha)
                (public/'release.json').write_text(json.dumps(manifest))
                package.mkdir(parents=True,exist_ok=True)
                for name in FAST_PUBLIC:
                    (package/name).parent.mkdir(parents=True,exist_ok=True)
                    shutil.copyfile(public/name,package/name)
                if presentation_sha:
                    require(self.presentation_head() == presentation_sha, "Presentation branch advanced")
                    presentation_ci_success(presentation_sha, self.get)
                else:
                    self.verify_candidate_head(sha)
                    ci_success(sha,self.get,presentation=True)
                previous = self.install_presentation(container,package,sha)
                revision = self.revision(sha)
                self.probe('http://127.0.0.1:3049',sha,revision)
                self.probe(self.c['app_url'],sha,revision)
                next_state = dict(current,current_sha=sha,backend_sha=backend,revision=revision,lane='presentation')
                if presentation_sha:
                    next_state.update(application_sha=current.get('application_sha', current['current_sha']), presentation_sha=presentation_sha)
                else:
                    next_state.pop('application_sha', None)
                    next_state.pop('presentation_sha', None)
                atomic_json(self.state_path,next_state)
        except Exception:
            if previous:
                self.run(['docker','exec','--user','0',container,'node','scripts/activate-presentation.mjs','rollback',previous],env=self.env)
                self.probe('http://127.0.0.1:3049',current['current_sha'],current['revision'])
            if package.exists():
                shutil.rmtree(package)
            raise
        self.run(['docker','exec','--user','0',container,'node','scripts/activate-presentation.mjs','cleanup'],env=self.env)
        self.cleanup_presentations(sha)

    def cleanup_presentations(self, keep=None):
        parent = self.state_dir/'presentation-packages'
        if parent.exists():
            for child in parent.iterdir():
                if valid_sha(child.name) and child.name!=keep and child.is_dir() and not child.is_symlink():
                    shutil.rmtree(child)

    def activate(self, sha, current):
        old, old_sha = current["current_release"], current["current_sha"]
        old_image = self.inspect_web(old)
        rendered = json.loads(self.compose(sha, "config", "--format", "json"))
        require(rendered["services"]["web"].get("command") == NEXT_START, "Installed compose must disable migration startup")
        require(rendered["services"]["web"]["image"] == IMAGE + sha, "Installed compose image mismatch")
        require(digest(Path(self.c["font_file"]).read_bytes()) == self.c["font_sha256"], "Licensed font checksum mismatch")
        activated = False
        try:
            self.cleanup_candidate()
            with tempfile.TemporaryDirectory(prefix="build-", dir=self.state_dir) as directory:
                staging = Path(directory)
                archive = staging / "source.tar"
                self.git("archive", "--format=tar", "--output=" + str(archive), sha)
                with tarfile.open(archive) as source:
                    for member in source.getmembers():
                        require(not Path(member.name).is_absolute() and ".." not in Path(member.name).parts and (member.isfile() or member.isdir()), "Unsafe archive member")
                    source.extractall(staging)
                archive.unlink()
                public = staging / "apps/cms/public"
                (public / "fonts").mkdir(parents=True, exist_ok=True)
                shutil.copyfile(self.c["font_file"], public / "fonts/Articulat-web.woff2")
                version = json.loads((staging/'apps/cms/src/modules/shared/site-version.json').read_text())['version']
                (public / "release.json").write_text(json.dumps({"commit": sha, "backend_commit":sha,"version":version,"lane":"application", "built_at": datetime.datetime.now(datetime.timezone.utc).isoformat()}))
                self.run(["docker", "build", "--file", str(staging / "ops/deploy/Dockerfile"), "--tag", IMAGE + sha, str(staging)], env=self.env)
            self.compose(sha, "run", "--detach", "--no-deps", "--pull", "never", "--env", "LVD_WORKERS_DISABLED=1", "--label", "traefik.enable=false", "--label", "lvd.auto-release=true", "--name", CANDIDATE, "--publish", "127.0.0.1:3050:3000", "web", *NEXT_START)
            revision = self.revision(sha)
            self.probe("http://127.0.0.1:3050", sha, revision)
            self.verify_candidate_head(sha)
            ci_success(sha, self.get)
            activated = True  # Even a partially failed compose up must restore the previous web.
            self.compose(sha, "up", "--detach", "--no-deps", "--no-build", "--pull", "never", "web")
            self.inspect_web(sha)
            self.probe("http://127.0.0.1:3049", sha, revision)
            self.probe(self.c["app_url"], sha, revision)
            next_state = {"current_sha": sha, "current_release": sha, "previous_sha": old_sha, "previous_release": old, "revision": revision,"backend_sha":sha,"lane":"application"}
        except Exception:
            if activated:
                self.compose(old, "up", "--detach", "--no-deps", "--no-build", "--pull", "never", "web")
                require(self.inspect_web(old) == old_image, "Rollback image changed")
                if current.get('backend_sha',old_sha)!=old_sha:
                    self.install_presentation(self.web_container(current),self.state_dir/'presentation-packages'/old_sha,old_sha)
                # Initial manually deployed releases predate release.json.
                for origin in ["http://127.0.0.1:3049", self.c["app_url"]]:
                    self.probe(origin, old_sha, "", full=False, require_commit="revision" in current)
            raise
        finally:
            self.cleanup_candidate()
        atomic_json(self.state_path, next_state)
        self.cleanup_presentations()

    def presentation_head(self):
        ref = f"refs/heads/{PRESENTATION_BRANCH}"
        advertised = self.git("ls-remote", "--heads", "origin", ref)
        if not advertised:
            return None
        self.git("fetch", "origin", f"+{ref}:{ref}")
        sha = self.git("rev-parse", ref)
        require(valid_sha(sha), "Invalid presentation branch revision")
        return sha

    def deploy_independent_presentation(self, head, current, check):
        from presentation_overlay import overlay_tree

        candidate = self.presentation_head()
        if not candidate or candidate == current.get("presentation_sha"):
            return None
        self.policies(candidate)
        # Compare against the actually applied application snapshot, even if
        # the running container has previously received a same-branch overlay.
        application = current.get("application_sha", current["current_sha"])
        tree = overlay_tree(head, application, candidate, ("git", "--git-dir", str(self.mirror)))
        if not tree or tree == current["current_sha"]:
            return None
        presentation_ci_success(candidate, self.get)
        if check:
            return f"approved independent presentation {candidate}"
        self.git("update-ref", "refs/lvd/presentation-tree", tree)
        self.activate_presentation(tree, current, candidate)
        return f"activated independent presentation {candidate}"

    def once(self, check=False):
        bootstrap = not self.state_path.exists()
        current = load_json(self.state_path, {"current_sha": self.c["initial_sha"], "current_release": self.c["initial_release"]})
        require(valid_sha(current.get("current_sha")) and valid_tag(current.get("current_release")), "Invalid release state")
        retry = load_json(self.retry_path, {})
        fingerprint = digest(json.dumps(self.c, sort_keys=True).encode())
        if retry.get("config") != fingerprint:
            retry = {}
        now = time.time()
        if now < retry.get("github_next_poll", 0):
            return "GitHub API rate limit cooldown"
        independent = not bootstrap and self.c.get("independent_presentation") and current.get("backend_sha")
        if not independent and now < retry.get("next_poll", 0):
            return "pending/backoff"
        sha = self.head()
        if independent and now >= retry.get("presentation_next_poll", 0):
            try:
                result = self.deploy_independent_presentation(sha, current, check)
                if result:
                    return result
            except (ReleaseError, subprocess.SubprocessError) as error:
                print(f"Independent presentation waiting: {error}")
                field = "github_next_poll" if str(error).startswith("GitHub API rate/access") else "presentation_next_poll"
                retry.update(config=fingerprint, **{field: now + (error.seconds if isinstance(error, APIBackoff) else 60)})
                if not check:
                    atomic_json(self.retry_path, retry)
                if field == "github_next_poll":
                    return str(error)
        application_sha = current.get("application_sha", current["current_sha"])
        if now < retry.get("next_poll", 0):
            return "pending/backoff"
        if sha == application_sha:
            return "unchanged"
        if retry.get("config") == fingerprint and retry.get("failed_sha") == sha:
            raise ReleaseError("This SHA is quarantined; push a fix or refresh bootstrap approval")
        try:
            self.git("merge-base", "--is-ancestor", application_sha, sha)
            self.policies(sha)
            paths = self.git("diff", "--name-only", "--no-renames", application_sha, sha).splitlines()
            if not classify(paths) and not bootstrap:
                return "no application changes"
            fast = not bootstrap and presentation_only(paths) and current.get('backend_sha')
            try:
                ci_success(sha, self.get, require_full=not fast, presentation=bool(fast))
            except APIBackoff as error:
                if str(error).startswith("GitHub API rate/access"):
                    raise
                ready = self.ready_ancestor(sha,dict(current,current_sha=application_sha)) if not bootstrap else None
                if not ready:raise
                sha,fast = ready
            if check:
                return f"approved candidate {sha}; no Docker/state changes performed"
            if fast:
                self.activate_presentation(sha,current)
            else:
                self.activate(sha, current)
            atomic_json(self.retry_path, {})
            return f"activated {sha}"
        except APIBackoff as error:
            if not check:
                field = "github_next_poll" if str(error).startswith("GitHub API rate/access") else "next_poll"
                retry.update(config=fingerprint, **{field: time.time() + max(90 if independent and not fast else self.c["poll_seconds"], error.seconds)})
                atomic_json(self.retry_path, retry)
            return str(error)
        except Exception:
            if not check:
                atomic_json(self.retry_path, {"config": fingerprint, "failed_sha": sha})
            raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", default="/etc/luatvietduc-deploy/config.json")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--once", action="store_true")
    args = parser.parse_args()
    try:
        trusted_file(args.config)
        config = config_checked(json.loads(Path(args.config).read_text()))
        for key in ["compose_file", "env_file", "backup_script", "font_file"]:
            trusted_file(config[key])
        state = Path(config["state_dir"])
        require(state.is_dir() and state.stat().st_uid == 0 and not state.stat().st_mode & 0o077, "State directory must be root-owned mode0700")
        with (state / "deploy.lock").open("a") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError:
                print("Another release check is running")
                return 0
            def terminate(_signum, _frame):
                raise ReleaseError("Termination requested")
            signal.signal(signal.SIGTERM, terminate)
            print(Engine(config).once(check=args.check))
        return 0
    except Exception as error:
        print(f"Release stopped: {error}")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
